import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { SignOutButton } from "./sign-out-button";
import styles from "./recipes.module.css";

export default async function RecipesPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) redirect("/sign-in");

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Your recipes</h1>
        <SignOutButton />
      </header>
      <p className={styles.empty}>No recipes yet. Type in one you found.</p>
    </main>
  );
}
