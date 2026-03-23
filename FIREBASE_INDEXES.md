This repository includes a Firestore composite index definition used by the app.

File: `firestore.indexes.json`

What it contains
- A composite index for the `interviews` collection used by queries that filter on `finalized` and `userId` and order by `createdAt`.

Deploying the index with the Firebase CLI
1. Install the Firebase CLI (if not already installed):
   npm install -g firebase-tools

2. Login and select your project:
   firebase login
   firebase use --add

3. Deploy the indexes:
   firebase deploy --only firestore:indexes

This will upload `firestore.indexes.json` and trigger index creation in your Firebase project. Wait until Firebase shows the index as "built" in the console before testing the queries.

If you prefer using the Firebase Console UI, click the "create index" link shown in the runtime error overlay and confirm the settings there.
