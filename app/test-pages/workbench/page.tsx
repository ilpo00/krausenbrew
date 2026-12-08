import { starters } from "@krausenbrew/catalog";
import { notFound } from "next/navigation";
import { Workbench } from "../../workbench/workbench";

export const dynamic = "force-dynamic";

export default function WorkbenchTestPage() {
  if (process.env.KRAUSENBREW_TEST_PAGES !== "1") notFound();
  return (
    <main>
      <h1>Workbench</h1>
      <Workbench starter={starters[0]} />
    </main>
  );
}
