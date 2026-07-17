import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_AGENT_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_AGENT_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_AGENT_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_AGENT_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_AGENT_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_AGENT_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_AGENT_MEASUREMENT_ID,
};

// Initialize Agent App
const agentApp = getApps().find(app => app.name === "agentApp") 
  || initializeApp(firebaseConfig, "agentApp");

export const agentDb = getFirestore(agentApp);
