import { describe, expect, it } from 'vitest';
import {
  REGISTER_CSV_TEMPLATE,
  cellToExpiryDateString,
  commitRegisterImport,
  commitSalesImport,
  parseRegisterQuantityCell,
  previewRegisterImportCsv,
  previewRegisterImportFile,
  previewRegisterImportFromRows,
  previewRegisterImportXlsx,
  previewSalesImportCsv,
  previewSalesImportXlsx,
} from '../services/importService';
import {
  addBatch,
  addProduct,
  getBatches,
  getProducts,
  getSales,
} from '../services/registerService';
import { MemoryStorageAdapter, STORAGE_KEY } from '../services/storage';
import { addSupplier } from '../services/suppliersService';

const TODAY = '2026-12-02';

function makeDeps() {
  let n = 0;
  return {
    storage: new MemoryStorageAdapter(),
    generateId: () => {
      n += 1;
      return `id-${n}`;
    },
  };
}

/**
 * Builds a minimal valid uncompressed (.xlsx) ZIP archive containing one worksheet
 * with a date cell (serial 46477 = 2027-03-31) and string/number cells so
 * read-excel-file parses it end-to-end without external dependencies.
 */
function buildMinimalXlsx(opts: {
  sheetXml: string;
  stylesXml?: string;
}): Uint8Array {
  const files: Array<{ name: string; content: Uint8Array }> = [
    {
      name: '[Content_Types].xml',
      content: new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '</Types>',
      ),
    },
    {
      name: '_rels/.rels',
      content: new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>',
      ),
    },
    {
      name: 'xl/workbook.xml',
      content: new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>' +
          '</workbook>',
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          '</Relationships>',
      ),
    },
    {
      name: 'xl/styles.xml',
      content: new TextEncoder().encode(
        opts.stylesXml ??
          '<?xml version="1.0" encoding="UTF-8"?>' +
            '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
            '<cellXfs count="2">' +
            '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>' +
            '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>' +
            '</cellXfs>' +
            '</styleSheet>',
      ),
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: new TextEncoder().encode(opts.sheetXml),
    },
  ];

  // Minimal ZIP (STORE method 0) with CRC32
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[i] = c >>> 0;
  }
  const crc32 = (bytes: Uint8Array): number => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
      c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = new TextEncoder().encode(file.name);
    const crc = crc32(file.content);
    const size = file.content.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, file.content);
    centralParts.push(centralHeader);
    offset += localHeader.length + file.content.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const allParts = [...localParts, ...centralParts, eocd];
  const totalLen = allParts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of allParts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

describe('FR3 register bulk import', () => {
  it('parses "40 strips" quantity cells and rejects fractional/non-positive quantities', () => {
    expect(parseRegisterQuantityCell('40 strips')).toEqual({
      ok: true,
      value: { quantity: 40, extractedUnit: 'strips' },
    });
    expect(parseRegisterQuantityCell(' 12   boxes ')).toEqual({
      ok: true,
      value: { quantity: 12, extractedUnit: 'boxes' },
    });
    expect(parseRegisterQuantityCell(6)).toEqual({
      ok: true,
      value: { quantity: 6, extractedUnit: null },
    });
    expect(parseRegisterQuantityCell('40.5 strips').ok).toBe(false);
    expect(parseRegisterQuantityCell('0 strips').ok).toBe(false);
    expect(parseRegisterQuantityCell('-4').ok).toBe(false);
  });

  it('handles BOM, CRLF, quoted commas, mixed valid/invalid/duplicate rows and "40 strips"', () => {
    const deps = makeDeps();
    const aci = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    const square = addSupplier(
      { name: 'Square', returnAccepted: true, returnCutoffDays: 60 },
      deps,
    );
    const beximco = addSupplier(
      { name: 'Beximco', returnAccepted: false, returnCutoffDays: null },
      deps,
    );
    expect(aci.ok && square.ok && beximco.ok).toBe(true);
    if (!aci.ok) return;

    // Pre-existing product + batch to test DB duplicate skipping
    const existingProd = addProduct(
      { name: 'Seclo', strength: '20mg', unit: 'boxes', supplierId: aci.value.id },
      TODAY,
      deps,
    );
    if (!existingProd.ok) return;
    addBatch(
      { productId: existingProd.value.id, quantity: 5, expiry: '01/2027' },
      TODAY,
      deps,
    );

    const csv =
      '\uFEFF' +
      [
        ' Product Name , Strength , Unit , Qty , Exp , Supplier Name , Cost Price ',
        'Napa Extra,, ,40 strips,03/2027,aci,12.50',
        '"Paracetamol, Extra",500mg,boxes,12,01/2027,Square,30',
        ' , , , , , , ', // empty row ignored, preserves row numbers
        'Napa Extra,,,10 strips,03/2027,ACI,', // in-file duplicate of row 2
        'Seclo,20mg,boxes,8,01/2027,ACI,', // DB duplicate
        'Unknown Med,,bottles,6,12/2026,UnknownCo,', // unknown supplier
        'Bad Qty,,strips,5.5,12/2026,Beximco,', // fractional qty
        'Past Exp,,bottles,6,2026-11-01,Beximco,', // past expiry
      ].join('\r\n');

    const previewRes = previewRegisterImportCsv(csv, TODAY, deps);
    expect(previewRes.ok).toBe(true);
    if (!previewRes.ok) return;

    const preview = previewRes.value;
    expect(preview.validCount).toBe(2);
    expect(preview.duplicateCount).toBe(2);
    expect(preview.errorCount).toBe(3);
    expect(preview.validRows[0]).toMatchObject({
      rowNumber: 2,
      productName: 'Napa Extra',
      unit: 'strips',
      quantity: 40,
      expiryDate: '2027-03-31',
      costPrice: 12.5,
    });
    expect(preview.validRows[1]).toMatchObject({
      rowNumber: 3,
      productName: 'Paracetamol, Extra',
      strength: '500mg',
      unit: 'boxes',
      quantity: 12,
      expiryDate: '2027-01-31',
    });
    expect(preview.errors.map((e) => e.rowNumber)).toEqual([7, 8, 9]);
    expect(preview.errors[0].reason).toContain("Unknown supplier 'UnknownCo'");

    const commitRes = commitRegisterImport(preview, TODAY, deps);
    expect(commitRes.ok).toBe(true);
    if (!commitRes.ok) return;
    expect(commitRes.value).toEqual({
      productsCreated: 2,
      batchesCreated: 2,
      skippedDuplicates: 0,
    });
    expect(getProducts(deps)).toHaveLength(3);
    expect(getBatches(deps)).toHaveLength(3);
  });

  it('imports the CSV template cleanly when suppliers exist', () => {
    const deps = makeDeps();
    addSupplier({ name: 'ACI', returnAccepted: true, returnCutoffDays: 90 }, deps);
    addSupplier({ name: 'Square', returnAccepted: true, returnCutoffDays: 60 }, deps);
    addSupplier({ name: 'Beximco', returnAccepted: true, returnCutoffDays: 60 }, deps);

    const preview = previewRegisterImportCsv(REGISTER_CSV_TEMPLATE, TODAY, deps);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.value.validCount).toBe(3);
    expect(preview.value.errorCount).toBe(0);
  });

  it('handles 850+ rows and rejects > 20,000 rows or > 5 MB file', async () => {
    const deps = makeDeps();
    addSupplier({ name: 'ACI', returnAccepted: true, returnCutoffDays: 90 }, deps);

    const lines = ['name,unit,quantity,expiry,supplier'];
    for (let i = 1; i <= 850; i += 1) {
      lines.push(`Product ${i},strips,${i},03/2027,ACI`);
    }
    const preview = previewRegisterImportCsv(lines.join('\n'), TODAY, deps);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.value.validCount).toBe(850);

    const commit = commitRegisterImport(preview.value, TODAY, deps);
    expect(commit.ok).toBe(true);
    expect(getProducts(deps)).toHaveLength(850);
    expect(getBatches(deps)).toHaveLength(850);

    // > 20,000 rows rejected
    const oversizedRows = [['name', 'unit', 'quantity', 'expiry', 'supplier']];
    for (let i = 0; i < 20_001; i += 1) {
      oversizedRows.push(['Napa', 'strips', '10', '03/2027', 'ACI']);
    }
    // Check via parseCsvString limit using file or CSV string
    const tooManyCsv = oversizedRows.map((r) => r.join(',')).join('\n');
    expect(previewRegisterImportCsv(tooManyCsv, TODAY, deps).ok).toBe(false);

    // > 5 MB file rejected
    const bigFile = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.csv', {
      type: 'text/csv',
    });
    const bigFileRes = await previewRegisterImportFile(bigFile, TODAY, deps);
    expect(bigFileRes.ok).toBe(false);
  });

  it('converts Excel string, number, and Date cells identically across timezones (read-excel-file)', async () => {
    const deps = makeDeps();
    addSupplier({ name: 'ACI', returnAccepted: true, returnCutoffDays: 90 }, deps);

    // Direct cell converter tests
    expect(cellToExpiryDateString('03/2027', TODAY)).toEqual({
      ok: true,
      value: '2027-03-31',
    });
    expect(cellToExpiryDateString(46477, TODAY)).toEqual({
      ok: true,
      value: '2027-03-31',
    });
    expect(
      cellToExpiryDateString(new Date(Date.UTC(2027, 2, 31)), TODAY),
    ).toEqual({
      ok: true,
      value: '2027-03-31',
    });

    // Real .xlsx workbook containing a styled Excel date cell (serial 46477 -> 2027-03-31)
    const sheetXml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetData>' +
      '<row r="1">' +
      '<c r="A1" t="inlineStr"><is><t>name</t></is></c>' +
      '<c r="B1" t="inlineStr"><is><t>quantity</t></is></c>' +
      '<c r="C1" t="inlineStr"><is><t>expiry</t></is></c>' +
      '<c r="D1" t="inlineStr"><is><t>supplier</t></is></c>' +
      '</row>' +
      '<row r="2">' +
      '<c r="A2" t="inlineStr"><is><t>Napa Extra</t></is></c>' +
      '<c r="B2" t="inlineStr"><is><t>40 strips</t></is></c>' +
      '<c r="C2" s="1"><v>46477</v></c>' +
      '<c r="D2" t="inlineStr"><is><t>ACI</t></is></c>' +
      '</row>' +
      '</sheetData>' +
      '</worksheet>';

    const xlsxBytes = buildMinimalXlsx({ sheetXml });
    const previewRes = await previewRegisterImportXlsx(xlsxBytes, TODAY, deps);
    expect(previewRes.ok).toBe(true);
    if (!previewRes.ok) return;
    expect(previewRes.value.validCount).toBe(1);
    expect(previewRes.value.validRows[0].expiryDate).toBe('2027-03-31');
    expect(previewRes.value.validRows[0].unit).toBe('strips');
  });

  it('leaves state unchanged when storage fails during commitRegisterImport', () => {
    const deps = makeDeps();
    addSupplier({ name: 'ACI', returnAccepted: true, returnCutoffDays: 90 }, deps);

    const preview = previewRegisterImportFromRows(
      [
        ['name', 'unit', 'quantity', 'expiry', 'supplier'],
        ['Napa Extra', 'strips', '40', '03/2027', 'ACI'],
      ],
      TODAY,
      deps,
    );
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    const before = deps.storage.getItem(STORAGE_KEY);
    deps.storage.throwOnSet = true;
    const failed = commitRegisterImport(preview.value, TODAY, deps);
    expect(failed.ok).toBe(false);
    deps.storage.throwOnSet = false;
    expect(deps.storage.getItem(STORAGE_KEY)).toBe(before);
    expect(getProducts(deps)).toHaveLength(0);
  });
});

describe('FR7 sales history import', () => {
  it('detects ambiguous product matches and imports valid rows without changing stock', async () => {
    const deps = makeDeps();
    const aci = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    const square = addSupplier(
      { name: 'Square', returnAccepted: true, returnCutoffDays: 60 },
      deps,
    );
    if (!aci.ok || !square.ok) throw new Error('Expected suppliers');

    const s20 = addProduct(
      { name: 'Seclo', strength: '20mg', unit: 'boxes', supplierId: aci.value.id },
      TODAY,
      deps,
    );
    const s40 = addProduct(
      { name: 'Seclo', strength: '40mg', unit: 'boxes', supplierId: square.value.id },
      TODAY,
      deps,
    );
    if (!s20.ok || !s40.ok) throw new Error('Expected products');

    addBatch(
      { productId: s20.value.id, quantity: 50, expiry: '03/2027' },
      TODAY,
      deps,
    );

    const csv = [
      'product,strength,supplier,quantity,date',
      'Seclo,,,5,2026-12-01', // ambiguous
      'Seclo,20mg,,5,2026-12-01', // disambiguated by strength
      'Seclo,20mg,ACI,3,2026-12-01', // multiple sales same day allowed
      'Seclo,20mg,,4,2026-12-05', // future date rejected
      'Seclo,20mg,,4,12/2026', // MM/YYYY not accepted for sales date
      'Missing,,,2,2026-12-01', // unknown product
    ].join('\n');

    const previewRes = previewSalesImportCsv(csv, TODAY, deps);
    expect(previewRes.ok).toBe(true);
    if (!previewRes.ok) return;

    expect(previewRes.value.validCount).toBe(2);
    expect(previewRes.value.errorCount).toBe(4);
    expect(previewRes.value.errors[0].reason.toLowerCase()).toContain(
      'ambiguous, add strength or supplier',
    );

    const commitRes = commitSalesImport(previewRes.value, deps);
    expect(commitRes.ok).toBe(true);
    if (!commitRes.ok) return;
    expect(commitRes.value.salesCreated).toBe(2);
    expect(getSales(deps)).toHaveLength(2);
    // Stock MUST NOT change for imported sales history!
    expect(getBatches(deps)[0].quantity).toBe(50);

    // Also test xlsx sale date cell
    const sheetXml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetData>' +
      '<row r="1">' +
      '<c r="A1" t="inlineStr"><is><t>product</t></is></c>' +
      '<c r="B1" t="inlineStr"><is><t>strength</t></is></c>' +
      '<c r="C1" t="inlineStr"><is><t>quantity</t></is></c>' +
      '<c r="D1" t="inlineStr"><is><t>date</t></is></c>' +
      '</row>' +
      '<row r="2">' +
      '<c r="A2" t="inlineStr"><is><t>Seclo</t></is></c>' +
      '<c r="B2" t="inlineStr"><is><t>20mg</t></is></c>' +
      '<c r="C2"><v>7</v></c>' +
      '<c r="D2" s="1"><v>46357</v></c>' + // 2026-12-01
      '</row>' +
      '</sheetData>' +
      '</worksheet>';
    const xlsxRes = await previewSalesImportXlsx(
      buildMinimalXlsx({ sheetXml }),
      TODAY,
      deps,
    );
    expect(xlsxRes.ok).toBe(true);
    if (xlsxRes.ok) {
      expect(xlsxRes.value.validCount).toBe(1);
      expect(xlsxRes.value.validRows[0].date).toBe('2026-12-01');
    }
  });
});
