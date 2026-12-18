// Firebase's web configuration is public client configuration, not a server secret.
export const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_WEB_API_KEY",
  authDomain: "YOUR_FIREBASE_PROJECT.firebaseapp.com",
  projectId: "YOUR_FIREBASE_PROJECT_ID",
  appId: "YOUR_FIREBASE_WEB_APP_ID"
};

// Add each authorized Firebase Auth UID here after signing in.
export const adminUids = [];
