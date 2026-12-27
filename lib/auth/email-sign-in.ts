export function emailSignInEnabled(): boolean {
  return process.env.NEXT_PUBLIC_EMAIL_SIGN_IN === "1";
}
