export {
  clickSetupSubmit,
  fillLoginForm,
  fillRegisterForm,
  fillSetupForm,
  openApp,
  openRegister,
  openSetup,
  registerAndWait,
  reloadSignedIn,
  signOut,
  submitLogin,
  submitRegister,
  submitSetup,
  switchToLogin,
  switchToRegister,
  waitForSignedIn,
} from './auth'
export {
  adminSignOut,
  fillAdminLoginForm,
  openAdminPortal,
  signInAtAdminPortal,
  submitAdminLogin,
  waitForAdminArea,
} from './admin'
export {
  assertEmptyNotes,
  assertNoteCount,
  cancelDelete,
  confirmDelete,
  confirmDeleteWithLoading,
  createNoteAndWait,
  fillNoteForm,
  noteItem,
  startDelete,
  submitCreateNote,
} from './notes'
export { waitForAlert } from './feedback'
export {
  assertDescribedByText,
  assertDesignButton,
  assertDesignCheckboxLabel,
  assertDesignDescription,
  assertDesignField,
  assertDesignFieldError,
  assertDesignRoot,
  assertLoadingButton,
} from './design-system'
