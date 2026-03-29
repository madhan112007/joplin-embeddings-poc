// Minimal type shims for Joplin plugin API types.
// Joplin provides the real implementations at runtime via the 'api' external.

export enum MenuItemLocation {
  File = 'file',
  Edit = 'edit',
  View = 'view',
  Note = 'note',
  Tools = 'tools',
  Help = 'help',
}

export enum ContentScriptType {
  MarkdownItPlugin = 'markdownItPlugin',
  CodeMirrorPlugin = 'codeMirrorPlugin',
}

export interface MenuItem {
  commandName: string;
  label?: string;
}
