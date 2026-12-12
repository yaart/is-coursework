import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import { ConfirmProvider } from './components/ConfirmDialog.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import PatientDashboard from './pages/patient/PatientDashboard.jsx';
import PatientBooking from './pages/patient/PatientBooking.jsx';
import PatientAppointments from './pages/patient/PatientAppointments.jsx';
import PatientWaitlist from './pages/patient/PatientWaitlist.jsx';
import PatientEpisodes from './pages/patient/PatientEpisodes.jsx';
import DoctorAppointments from './pages/doctor/DoctorAppointments.jsx';
import DoctorPatients from './pages/doctor/DoctorPatients.jsx';
import DoctorQuestionnaires from './pages/doctor/DoctorQuestionnaires.jsx';
import RegistrarAppointments from './pages/registrar/RegistrarAppointments.jsx';
import RegistrarPatients from './pages/registrar/RegistrarPatients.jsx';
import RegistrarWaitlist from './pages/registrar/RegistrarWaitlist.jsx';
import AdminAnalytics from './pages/admin/AdminAnalytics.jsx';
import AdminUsers from './pages/admin/AdminUsers.jsx';
import AdminSchedules from './pages/admin/AdminSchedules.jsx';
import AdminSettings from './pages/admin/AdminSettings.jsx';
import AdminAudit from './pages/admin/AdminAudit.jsx';

const NAV = {
  patient: [
    { key: 'dashboard', label: 'Обзор', icon: 'home', component: PatientDashboard },
    { key: 'booking', label: 'Записаться на приём', icon: 'calendar-plus', component: PatientBooking },
    { key: 'appointments', label: 'Мои записи', icon: 'calendar', component: PatientAppointments },
    { key: 'waitlist', label: 'Лист ожидания', icon: 'clock', component: PatientWaitlist },
    { key: 'episodes', label: 'Мои эпизоды', icon: 'folder', component: PatientEpisodes },
  ],
  doctor: [
    { key: 'dashboard', label: 'Рабочий день', icon: 'stethoscope', component: DoctorAppointments },
    { key: 'patients', label: 'Пациенты', icon: 'users', component: DoctorPatients },
    { key: 'questionnaires', label: 'Опросники', icon: 'clipboard', component: DoctorQuestionnaires },
  ],
  registrar: [
    { key: 'dashboard', label: 'Записи', icon: 'calendar', component: RegistrarAppointments },
    { key: 'patients', label: 'Пациенты', icon: 'users', component: RegistrarPatients },
    { key: 'waitlist', label: 'Лист ожидания', icon: 'clock', component: RegistrarWaitlist },
  ],
  admin: [
    { key: 'dashboard', label: 'Обзор', icon: 'chart', component: AdminAnalytics },
    { key: 'users', label: 'Пользователи', icon: 'users', component: AdminUsers },
    { key: 'schedules', label: 'Расписания', icon: 'calendar', component: AdminSchedules },
    { key: 'settings', label: 'Настройки', icon: 'settings', component: AdminSettings },
    { key: 'audit', label: 'Аудит', icon: 'shield', component: AdminAudit },
  ],
};

function readRoute(defaultKey = 'dashboard') {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return hash || defaultKey;
}

function Shell() {
  const { session, user, logout } = useAuth();
  const [route, setRoute] = useState(() => readRoute('dashboard'));

  useEffect(() => {
    const onHash = () => setRoute(readRoute('dashboard'));
    const onUnauthorized = () => logout();
    window.addEventListener('hashchange', onHash);
    window.addEventListener('mis:unauthorized', onUnauthorized);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('mis:unauthorized', onUnauthorized);
    };
  }, [logout]);

  useEffect(() => {
    if (!user) return;
    const nav = NAV[user.role] || [];
    const current = readRoute('');
    if (nav.length > 0 && !nav.some((item) => item.key === current)) {
      window.location.hash = '#/';
      setRoute('dashboard');
    }
  }, [user?.role]);

  if (!session || !user) return <LoginPage />;
  if (user.mustChangePassword) return <ChangePasswordPage />;

  const nav = NAV[user.role] || [];
  if (nav.length === 0) {
    return <LoginPage />;
  }

  function navigate(key) {
    window.location.hash = key === 'dashboard' ? '#/' : `#/${key}`;
    setRoute(key);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const entry = nav.find((item) => item.key === route) || nav[0];
  const Page = entry.component;

  return (
    <Layout user={user} nav={nav} current={entry.key} navigate={navigate} logout={logout}>
      <Page navigate={navigate} />
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ConfirmProvider>
        <Shell />
      </ConfirmProvider>
    </AuthProvider>
  );
}
