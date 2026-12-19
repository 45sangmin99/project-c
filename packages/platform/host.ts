// Desktop can supply a narrow preload bridge without exposing Node to the renderer.
export interface Host {
  read(key: string): string | null;
  write(key: string, value: string): void;
  openSteam(appId: number, requirements: boolean): void;
}
export const steamUrl = (id: number, specs = false) =>
  "https://store.steampowered.com/app/" +
  id +
  "/?l=koreana" +
  (specs ? "#game_area_sys_req" : "");
const browser: Host = {
  read: (key) => localStorage.getItem(key),
  write: (key, value) => localStorage.setItem(key, value),
  openSteam: (id, specs) => {
    window.open(steamUrl(id, specs), "_blank", "noopener,noreferrer");
  },
};
export const host =
  (window as Window & { nookHost?: Host }).nookHost ?? browser;
