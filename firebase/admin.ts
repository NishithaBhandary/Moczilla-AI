import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

// Initialize Firebase Admin SDK
function initFirebaseAdmin() {
  const apps = getApps();

  // Ensure required env vars are present before attempting to initialize
  const hasServiceAccount =
    !!process.env.FIREBASE_PROJECT_ID &&
    !!process.env.FIREBASE_CLIENT_EMAIL &&
    !!process.env.FIREBASE_PRIVATE_KEY;

  if (!hasServiceAccount) {
    // If the service account is not configured, do not initialize the Admin SDK.
    // Exporting stubbed `auth` and `db` objects keeps the app from crashing at
    // import time; attempts to use admin features will throw a clear error.
    console.warn(
      "Firebase Admin SDK not initialized. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY to enable admin features."
    );

    const throwNotInitialized = () => {
      throw new Error(
        "Firebase Admin SDK not initialized. Please provide service account env vars (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY)."
      );
    };

    // A proxy that throws on any property access/call
    const proxy = new Proxy(
      {},
      {
        get() {
          return throwNotInitialized;
        },
      }
    );

    return {
      auth: proxy as unknown as ReturnType<typeof getAuth>,
      db: proxy as unknown as ReturnType<typeof getFirestore>,
    };
  }

  if (!apps.length) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        // Replace newlines in the private key
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
    });
  }

  return {
    auth: getAuth(),
    db: getFirestore(),
  };
}

export const { auth, db } = initFirebaseAdmin();
