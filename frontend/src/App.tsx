import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { lazy, Suspense } from "react";
import SiteLayout from "./components/site/SiteLayout";
import DashboardLayout from "./components/DashboardLayout";
import { AccessModeProvider } from "@/contexts/AccessModeContext";
import PageSkeleton from "./components/skeletons/PageSkeleton";

// Lazy load pages
const Index = lazy(() => import("./pages/Index"));
const Features = lazy(() => import("./pages/Features"));
const Docs = lazy(() => import("./pages/Docs"));
const Contact = lazy(() => import("./pages/Contact"));
const Legal = lazy(() => import("./pages/Legal"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const VerificationPending = lazy(() => import("./pages/VerificationPending"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Dashboard = lazy(() => import("./pages/dashboard/Dashboard"));
const BIDashboardViewer = lazy(() => import("./pages/dashboard/BIDashboardViewer"));
const BiWorkspace = lazy(() => import("./pages/dashboard/BiWorkspace"));
const RequestWizard = lazy(() => import("./pages/dashboard/RequestWizard"));
const RequestDetail = lazy(() => import("./pages/dashboard/RequestDetail"));
const POSGeneratorPage = lazy(() => import("./pages/pos/POSGeneratorPage"));
const AccountSettings = lazy(() => import("./pages/dashboard/AccountSettings"));
const Affiliate = lazy(() => import("./pages/dashboard/Affiliate"));
const PosProjects = lazy(() => import("./pages/dashboard/PosProjects"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        {/* Below the top bars: at the bottom it covered the « Suivant » button. */}
        <Sonner position="top-center" offset={72} />
      <BrowserRouter>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route element={<SiteLayout />}>
              <Route path="/" element={<Index />} />
              <Route path="/features" element={<Features />} />
              <Route path="/docs" element={<Docs />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/terms" element={<Legal name="terms" />} />
              <Route path="/privacy" element={<Legal name="privacy" />} />
              <Route path="/blog" element={<Navigate to="/docs" replace />} />
            </Route>
            <Route path="/login" element={
              <Suspense fallback={<PageSkeleton />}>
                <Login />
              </Suspense>
            } />
            <Route path="/register" element={
              <Suspense fallback={<PageSkeleton />}>
                <Register />
              </Suspense>
            } />
            <Route path="/verification-pending" element={
              <Suspense fallback={<PageSkeleton />}>
                <VerificationPending />
              </Suspense>
            } />
            <Route path="/forgot-password" element={
              <Suspense fallback={<PageSkeleton />}>
                <ForgotPassword />
              </Suspense>
            } />
            <Route path="/reset-password" element={
              <Suspense fallback={<PageSkeleton />}>
                <ResetPassword />
              </Suspense>
            } />

            {/* Dashboard Routes (no Navbar/Footer, has DashboardLayout) */}
            <Route path="/dashboard" element={<DashboardLayout />}>
              <Route index element={
                <Suspense fallback={<PageSkeleton />}>
                  <Dashboard />
                </Suspense>
              } />
              {/* The generator lives at /pos-generator; this older address leads there. */}
              <Route path="generator" element={<Navigate to="/pos-generator" replace />} />
              <Route path="settings" element={
                <Suspense fallback={<PageSkeleton />}>
                  <AccountSettings />
                </Suspense>
              } />
              <Route path="affiliate" element={
                <Suspense fallback={<PageSkeleton />}>
                  <Affiliate />
                </Suspense>
              } />
              <Route path="projects" element={
                <Suspense fallback={<PageSkeleton />}>
                  <PosProjects />
                </Suspense>
              } />
              {/* Exports are sent from « Mon espace BI »; this older address leads there. */}
              <Route path="bi-export" element={<Navigate to="/dashboard/bi" replace />} />
              <Route path="bi-dashboard" element={
                <Suspense fallback={<PageSkeleton />}>
                  <BIDashboardViewer />
                </Suspense>
              } />
              <Route path="bi-dashboard/:dashboardId" element={
                <Suspense fallback={<PageSkeleton />}>
                  <BIDashboardViewer />
                </Suspense>
              } />
              <Route path="bi" element={
                <Suspense fallback={<PageSkeleton />}>
                  <BiWorkspace />
                </Suspense>
              } />
              <Route path="bi/requests/new" element={
                <Suspense fallback={<PageSkeleton />}>
                  <RequestWizard />
                </Suspense>
              } />
              <Route path="bi/requests/:id" element={
                <Suspense fallback={<PageSkeleton />}>
                  <RequestDetail />
                </Suspense>
              } />
            </Route>

            {/* POS Generator Route (with DashboardLayout sidebar) */}
            <Route path="/pos-generator" element={
              <DashboardLayout />
            }>
              <Route index element={
                <AccessModeProvider>
                  <Suspense fallback={<PageSkeleton />}>
                    <POSGeneratorPage />
                  </Suspense>
                </AccessModeProvider>
              } />
            </Route>

            {/* 404 Route */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
