import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { handleSignInReturn } from './lib/google'
import { initSync } from './lib/sync'

// Must run before the app reads the URL: Google's sign-in returns here with the token in the address.
initSync(handleSignInReturn())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
