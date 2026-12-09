import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ArenaProvider, useArena } from './context/ArenaContext';
import { AccountPage } from './pages/AccountPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { AuthPage } from './pages/AuthPage';
import { BookingPage } from './pages/BookingPage';
import { PaymentResultPage } from './pages/PaymentResultPage';
import { SchedulePage } from './pages/SchedulePage';
import { ReceptionDashboardPage, TrainerDashboardPage } from './pages/StaffWorkspaces';
import { AboutPage, FacilitiesPage, SportsPage, TrainersPage } from './pages/public/CatalogPages';
import { HomePage } from './pages/public/HomePage';
import {
  ArchitecturePage,
  CommunityPage,
  ContactsPage,
  MembershipsPage,
  NewsPage,
} from './pages/public/InfoPages';

function RouterView() {
  const { route } = useArena();
  const path = route.split('?')[0];

  if (path === '/' || path === '') return <HomePage />;
  if (path === '/about') return <AboutPage />;
  if (path === '/sports') return <SportsPage />;
  if (path === '/facilities') return <FacilitiesPage />;
  if (path.startsWith('/facilities/')) {
    return <FacilitiesPage slug={path.replace('/facilities/', '')} />;
  }
  if (path === '/trainers') return <TrainersPage />;
  if (path.startsWith('/trainers/')) {
    return <TrainersPage slug={path.replace('/trainers/', '')} />;
  }
  if (path === '/schedule') return <SchedulePage />;
  if (path === '/booking') return <BookingPage />;
  if (path === '/memberships') return <MembershipsPage />;
  if (path === '/news') return <NewsPage />;
  if (path === '/community') return <CommunityPage />;
  if (path === '/contacts') return <ContactsPage />;
  if (path === '/architecture') return <ArchitecturePage />;
  if (path === '/ai') return <AiAssistantPage />;
  if (path === '/auth') return <AuthPage />;
  if (path === '/account') return <AccountPage />;
  if (path === '/trainer') return <TrainerDashboardPage />;
  if (path === '/reception') return <ReceptionDashboardPage />;
  if (path === '/admin') return <AdminDashboardPage />;
  if (path === '/payment-result') return <PaymentResultPage />;

  return <HomePage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ArenaProvider>
        <Layout>
          <RouterView />
        </Layout>
      </ArenaProvider>
    </ErrorBoundary>
  );
}
