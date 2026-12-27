export function tomlSection(toml: string, section: string): Record<string, string> {
  const values: Record<string, string> = {};
  let current = "";
  for (const line of toml.split("\n")) {
    const header = /^\[(.+)\]\s*$/.exec(line);
    if (header) {
      current = header[1];
      continue;
    }
    const entry = /^(\w+)\s*=\s*(.+?)\s*$/.exec(line);
    if (entry && current === section) values[entry[1]] = entry[2];
  }
  return values;
}
