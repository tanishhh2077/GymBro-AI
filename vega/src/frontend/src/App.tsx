/* oxlint-disable react/only-export-components -- the route table is not a component, and its lazy pages are; fast refresh reloads this file fully. */
// The route table (docs/plans/frontend.md, "Routes and what each one calls").
// Screens load on demand, so the charts and the map are only downloaded by the
// pages that show them.

import { lazy } from 'react'
import { createBrowserRouter } from 'react-router'
import { Layout } from './components/Layout'
import { HomeRedirect, NotFoundPage, RequireUser, RoleGate } from './components/RequireRole'
import AuthPage from './routes/AuthPage'

const GoalsPage = lazy(() => import('./routes/GoalsPage'))
const ImportPage = lazy(() => import('./routes/ImportPage'))
const ActivitiesPage = lazy(() => import('./routes/ActivitiesPage'))
const ActivityPage = lazy(() => import('./routes/ActivityPage'))
const TrainingLogPage = lazy(() => import('./routes/TrainingLogPage'))
const PlanPage = lazy(() => import('./routes/PlanPage'))
const CoachPage = lazy(() => import('./routes/CoachPage'))
const SettingsPage = lazy(() => import('./routes/SettingsPage'))
const AdminPage = lazy(() => import('./routes/AdminPage'))

export const router = createBrowserRouter([
  { path: '/login', element: <AuthPage mode="login" /> },
  { path: '/register', element: <AuthPage mode="register" /> },
  {
    element: (
      <RequireUser>
        <Layout />
      </RequireUser>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      {
        element: <RoleGate role="athlete" />,
        children: [
          { path: 'goals', element: <GoalsPage /> },
          { path: 'import', element: <ImportPage /> },
          { path: 'activities', element: <ActivitiesPage /> },
          { path: 'activities/:id', element: <ActivityPage /> },
          { path: 'log', element: <TrainingLogPage /> },
          { path: 'plan', element: <PlanPage /> },
          { path: 'coach', element: <CoachPage /> },
          { path: 'settings', element: <SettingsPage /> },
        ],
      },
      {
        element: <RoleGate role="admin" />,
        children: [{ path: 'admin', element: <AdminPage /> }],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
