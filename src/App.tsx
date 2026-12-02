import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './shared/components/Layout';
import { RegisterPage } from './modules/data/pages/RegisterPage';
import { RulesPage } from './modules/data/pages/RulesPage';
import { SalesHistoryPage } from './modules/data/pages/SalesHistoryPage';
import { SuppliersPage } from './modules/data/pages/SuppliersPage';
import { DashboardPage } from './modules/report/pages/DashboardPage';
import { HistoryPage } from './modules/report/pages/HistoryPage';
import { InventoryPage } from './modules/report/pages/InventoryPage';
import { SummaryPage } from './modules/report/pages/SummaryPage';
import { TodayPage } from './modules/report/pages/TodayPage';
import { WatchPage } from './modules/report/pages/WatchPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/today" element={<TodayPage />} />
          <Route path="/today/all" element={<TodayPage showAll />} />
          <Route path="/watch" element={<WatchPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/summary" element={<SummaryPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
          <Route path="/rules" element={<RulesPage />} />
          <Route path="/sales" element={<SalesHistoryPage />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
