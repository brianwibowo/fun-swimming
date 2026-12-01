import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

export function ThemeSwitch() {
  const { theme = "system", setTheme } = useTheme();
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  return (
    <label className="theme-switch" title="Tema tampilan">
      <Icon size={16} aria-hidden="true" />
      <select aria-label="Tema tampilan" value={theme} onChange={(event) => setTheme(event.target.value)}>
        <option value="light">Terang</option>
        <option value="dark">Gelap</option>
        <option value="system">Sistem</option>
      </select>
    </label>
  );
}
