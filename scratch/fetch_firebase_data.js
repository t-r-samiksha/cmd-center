const { initializeApp } = require('firebase/app');
const { getFirestore, doc, getDoc, collection, limit, getDocs } = require('firebase/firestore');
const fs = require('fs');

const envContent = fs.readFileSync('.env', 'utf-8');
const env = {};
envContent.split('\n').forEach(line => {
  const parts = line.split('=');
  if (parts.length >= 2) {
    env[parts[0].trim()] = parts.slice(1).join('=').trim();
  }
});

const firebaseConfig = {
  apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: env.NEXT_PUBLIC_MEASUREMENT_ID,
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function run() {
  try {
    const configSnap = await getDoc(doc(db, 'settings', 'initiative_form_config'));
    if (configSnap.exists()) {
      console.log("=== INITIATIVE FORM CONFIG ===");
      console.log(JSON.stringify(configSnap.data(), null, 2));
    } else {
      console.log("No config found for settings/initiative_form_config");
    }

    const eventsSnap = await getDocs(collection(db, 'events'));
    if (!eventsSnap.empty) {
      console.log("\n=== SAMPLE EVENT ===");
      console.log(JSON.stringify(eventsSnap.docs[0].data(), null, 2));
    }
  } catch (error) {
    console.error("Error fetching data:", error);
  }
}

run();
