import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AidarApp } from "./app.tsx";
import { applyLook, readLook } from "./appearance.ts";
import { takeRefusal } from "./refusal.ts";
import { forgetPositions, navigate } from "./router.ts";
import { createStore } from "./store.ts";
import { createUploads } from "./upload.ts";

// Another person signed in: nothing of the page that the earlier one had open is shown to them (UX 21.3).
const store = createStore(() => {
  forgetPositions();
  navigate("/", { replace: true });
});
const uploads = createUploads(store);
const sent = takeRefusal(); // before anything else reads the address
applyLook(readLook()); // before the first paint
const root = document.getElementById("root");
if (!root) throw new Error("the page has no root");
createRoot(root).render(
  <StrictMode>
    <AidarApp store={store} uploads={uploads} sent={sent} />
  </StrictMode>,
);
store.start();

if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
