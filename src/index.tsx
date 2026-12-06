import { createRoot } from "react-dom/client";
import App from "./app";
import MultiTabsBrowserScreen from "./multi-tabs-browser-screen";

const container = document.getElementById("app");
const root = createRoot(container!);

async function startApp() {
  try {
    await navigator.locks.request("activecounter-app-tab", { ifAvailable: true }, lock => {
      if (!lock) {
        root.render(<MultiTabsBrowserScreen />);
        return;
      }

      root.render(<App />);
      // The browser releases the lock when this document is unloaded.
      return new Promise<void>(() => {});
    });
  } catch (error) {
    console.error("Nie udało się uzyskać blokady karty aplikacji.", error);
    root.render(
      <p role="alert" className="p-4 text-white">
        Nie udało się uruchomić blokady kart. Otwórz aplikację w aktualnej przeglądarce.
      </p>
    );
  }
}

void startApp();

