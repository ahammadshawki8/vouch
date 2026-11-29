import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/funnel-display/index.css";
import "@fontsource-variable/funnel-sans/index.css";
import "./styles/app.css";
import "./styles/motion.css";
import "./styles/photos.css";
import "./styles/how.css";
import "./styles/pages.css";
import { App } from "./App";
import { firebaseConfigured } from "./firebase/app";
import { switchRepo } from "./data/repo";

// Orders and receipts sync through Firestore when Firebase is configured; otherwise they stay in this browser.
// Loaded on its own so the landing page does not wait for it.
if (firebaseConfigured) switchRepo(import("./data/firestoreRepo").then((m) => m.firestoreRepo));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
