import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { createApiHabitRepository } from "./apiHabitRepository";
import { createCachedHabitRepository } from "./cachedHabitRepository";
import { getBrowserStorage } from "./storage";
import "./styles.css";

const repository = createCachedHabitRepository(
  createApiHabitRepository(),
  getBrowserStorage(),
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App repository={repository} />
  </StrictMode>,
);
