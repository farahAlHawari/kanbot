/**
 * Demo mode UI helpers and components
 */

import { Alert, Button, IconButton, Snackbar } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { resetMockDatabase, getDemoUserEmail, getDemoUserPassword } from './index';

/** Check if mock mode is enabled */
// eslint-disable-next-line react-refresh/only-export-components
export function isMockMode(): boolean {
  return import.meta.env.VITE_USE_MOCK === 'true';
}

/** Get demo user credentials */
// eslint-disable-next-line react-refresh/only-export-components
export function getDemoCredentials() {
  return {
    email: getDemoUserEmail(),
    password: getDemoUserPassword(),
  };
}

/** Demo mode banner component */
export function DemoModeBanner() {
  const [dismissed, setDismissed] = useState(() => {
    return sessionStorage.getItem('kanbot-demo-banner-dismissed') === 'true';
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const queryClient = useQueryClient();

  if (!isMockMode() || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    sessionStorage.setItem('kanbot-demo-banner-dismissed', 'true');
  };

  const handleReset = () => {
    resetMockDatabase();
    queryClient.clear();
    setConfirmOpen(false);
    setResetSuccess(true);
    
    // Reload after a short delay
    setTimeout(() => {
      window.location.href = '/projects';
    }, 1000);
  };

  return (
    <>
      <Alert
        severity="info"
        sx={{
          borderRadius: 0,
          borderTop: 'none',
          borderLeft: 'none',
          borderRight: 'none',
        }}
        action={
          <>
            <Button
              color="inherit"
              size="small"
              onClick={() => setConfirmOpen(true)}
              sx={{ mr: 1 }}
            >
              Reset demo data
            </Button>
            <IconButton
              size="small"
              aria-label="close"
              color="inherit"
              onClick={handleDismiss}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </>
        }
      >
        <strong>Demo mode:</strong> All data is fake and saved only in your browser.
      </Alert>

      {/* Confirmation dialog */}
      <Snackbar
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        message="Reset all demo data to initial state?"
        action={
          <>
            <Button color="primary" size="small" onClick={handleReset}>
              Reset
            </Button>
            <Button color="inherit" size="small" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
          </>
        }
      />

      {/* Success message */}
      <Snackbar
        open={resetSuccess}
        autoHideDuration={2000}
        onClose={() => setResetSuccess(false)}
        message="Demo data reset! Reloading..."
      />
    </>
  );
}

/** Sample data generators for forms */
// eslint-disable-next-line react-refresh/only-export-components
export const sampleData = {
  names: ['Alex Rivera', 'Sara Ahmad', 'Jordan Chen', 'Maya Patel', 'Chris Morrison'],
  
  generateEmail(): string {
    const names = ['alex', 'sara', 'jordan', 'maya', 'chris', 'demo'];
    const domains = ['example.com', 'demo.dev', 'test.com'];
    const randomName = names[Math.floor(Math.random() * names.length)];
    const randomDomain = domains[Math.floor(Math.random() * domains.length)];
    const randomNum = Math.floor(Math.random() * 999);
    return `${randomName}${randomNum}@${randomDomain}`;
  },

  projectNames: [
    'Mobile App Redesign',
    'E-commerce Platform',
    'Dashboard Refresh',
    'Customer Portal',
    'Marketing Website',
    'Internal Tools',
  ],

  projectDescriptions: [
    'Complete redesign with modern UI/UX patterns.',
    'Building a scalable e-commerce solution.',
    'Refreshing the admin dashboard experience.',
    'Self-service portal for customer support.',
    'New marketing site with CMS integration.',
    'Developer productivity and workflow tools.',
  ],

  sprintGoals: [
    'Foundation and core features',
    'User experience improvements',
    'Performance and optimization',
    'Bug fixes and polish',
    'New feature implementation',
    'Testing and documentation',
  ],

  todoPrompts: [
    'User authentication with social login',
    'Dashboard with analytics charts',
    'Search functionality with filters',
    'Real-time notifications',
    'File upload and management',
    'Mobile responsive design',
  ],

  sprintFocus: [
    'user experience and polish',
    'performance optimization',
    'new features and functionality',
    'bug fixes and stability',
    'testing and quality assurance',
  ],
};
