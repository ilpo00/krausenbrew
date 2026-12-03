import { ENGINE_VERSION } from "@krausenbrew/brew-calc";

export default function Home() {
  return (
    <main data-engine-version={ENGINE_VERSION}>
      <h1>Krausenbrew</h1>
    </main>
  );
}
