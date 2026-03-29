// Joplin injects `joplin` as a global at runtime.
// We declare it here so TypeScript is satisfied, then re-export it.

import { MenuItemLocation } from './types';

interface JoplinPanels {
  create(id: string): Promise<string>;
  setHtml(handle: string, html: string): Promise<void>;
  addScript(handle: string, scriptPath: string): Promise<void>;
  show(handle: string, show: boolean): Promise<void>;
  visible(handle: string): Promise<boolean>;
  onMessage(handle: string, callback: (msg: any) => Promise<any>): Promise<void>;
}

interface JoplinMenus {
  create(id: string, label: string, items: { commandName: string }[], location: MenuItemLocation): Promise<void>;
}

interface JoplinViews {
  panels: JoplinPanels;
  menus: JoplinMenus;
}

interface JoplinData {
  get(path: string[], query?: Record<string, unknown>): Promise<any>;
}

interface JoplinCommands {
  register(cmd: { name: string; label: string; execute: () => Promise<void> }): Promise<void>;
}

interface JoplinWorkspace {
  onNoteChange(callback: (event: { id: string }) => Promise<void>): Promise<void>;
}

interface JoplinPlugins {
  register(plugin: { onStart: () => Promise<void> }): Promise<void>;
  dataDir(): Promise<string>;
}

interface JoplinSettings {
  registerSection(name: string, section: { label: string }): Promise<void>;
  registerSettings(settings: Record<string, unknown>): Promise<void>;
  value(key: string): Promise<string>;
}

interface JoplinApi {
  plugins: JoplinPlugins;
  data: JoplinData;
  views: JoplinViews;
  commands: JoplinCommands;
  workspace: JoplinWorkspace;
  settings: JoplinSettings;
}

// eslint-disable-next-line no-var
declare var joplin: JoplinApi;

export default joplin;
