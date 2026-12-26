// What the owner sees. It speaks only through the sdk.
// In: answers. Out: asks. What it shows is in docs/spec.md, "The page".
// Check: scripts/up.sh
import { Client, type Health, listen } from "blueprint-sdk";
import { useEffect, useState } from "react";

const client = new Client("", "");

export function Page() {
  const [health, setHealth] = useState<Health>();
  const [hears, setHears] = useState(false);

  useEffect(() => {
    let stop: (() => Promise<void>) | undefined;
    let gone = false;
    const look = () => client.health().then(setHealth, () => setHealth(undefined));
    void client.health().then(async (got) => {
      setHealth(got);
      stop = await listen(got.bell, look);
      if (gone) await stop();
      else setHears(true);
    }, look);
    return () => {
      gone = true;
      void stop?.();
    };
  }, []);

  return (
    <main>
      <h1>Blueprint</h1>
      <ul>
        <li>Server: {health ? `up, contract ${health.contract}` : "away"}</li>
        <li>Store: {health?.store ? "up" : "away"}</li>
        <li>Events: {health?.events ? "up" : "away"}</li>
        <li>Bell: {hears ? "heard" : "not heard"}</li>
      </ul>
    </main>
  );
}
