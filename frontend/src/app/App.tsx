import { BrowserRouter } from "react-router";

import { AuthProvider } from "../features/account/AuthProvider";
import { AppFrame } from "./AppFrame";

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppFrame />
      </AuthProvider>
    </BrowserRouter>
  );
}
