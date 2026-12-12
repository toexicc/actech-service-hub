/** Inventory filters and PO dialogs belong to one page; ticket URLs remain separate record instances. */
export const workbenchPageKey = (path: string): string =>
  path.split("?")[0] === "/inventory-management" ? "/inventory-management" : path;
