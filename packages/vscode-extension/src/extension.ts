import * as vscode from "vscode";
import { VaultClient, extractNoteText, type VaultNote } from "./vaultClient";

const TOKEN_KEY = "newsDigest.vaultToken";

type TreeNode =
  | { kind: "section"; label: string; children: TreeNode[] }
  | { kind: "note"; note: VaultNote; unread?: boolean }
  | { kind: "story"; id: string; title: string; notes: VaultNote[] }
  | { kind: "message"; label: string };

class NewsTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private _onDidChange = new vscode.EventEmitter<TreeNode | undefined>();
  readonly onDidChangeTreeData = this._onDidChange.event;
  private root: TreeNode[] = [{ kind: "message", label: "Bind inbox and set token" }];

  refresh(nodes: TreeNode[]) {
    this.root = nodes;
    this._onDidChange.fire(undefined);
  }

  getTreeItem(element: TreeNode): vscode.TreeItem {
    if (element.kind === "section") {
      const item = new vscode.TreeItem(
        element.label,
        vscode.TreeItemCollapsibleState.Expanded,
      );
      return item;
    }
    if (element.kind === "story") {
      return new vscode.TreeItem(
        element.title,
        vscode.TreeItemCollapsibleState.Collapsed,
      );
    }
    if (element.kind === "note") {
      const item = new vscode.TreeItem(
        element.note.title,
        vscode.TreeItemCollapsibleState.None,
      );
      item.description =
        element.note.status === "retracted"
          ? "retracted"
          : element.unread
            ? "unread"
            : undefined;
      item.command = {
        command: "newsDigest.openNote",
        title: "Open",
        arguments: [element.note.id],
      };
      item.contextValue = "note";
      return item;
    }
    return new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.None);
  }

  getChildren(element?: TreeNode): TreeNode[] {
    if (!element) return this.root;
    if (element.kind === "section") return element.children;
    if (element.kind === "story") {
      return element.notes.map((n) => ({ kind: "note" as const, note: n }));
    }
    return [];
  }
}

async function getClient(
  context: vscode.ExtensionContext,
): Promise<{ client: VaultClient; inboxId: string } | undefined> {
  const cfg = vscode.workspace.getConfiguration("newsDigest");
  const vaultUrl = cfg.get<string>("vaultUrl") ?? "http://127.0.0.1:8787";
  const inboxId = cfg.get<string>("inboxId") ?? "";
  const token = await context.secrets.get(TOKEN_KEY);
  if (!token) {
    vscode.window.showWarningMessage("News Digest: set vault token first");
    return undefined;
  }
  if (!inboxId) {
    vscode.window.showWarningMessage("News Digest: bind an inbox to this workspace");
    return undefined;
  }
  return { client: new VaultClient(vaultUrl, token), inboxId };
}

export function activate(context: vscode.ExtensionContext) {
  const provider = new NewsTreeProvider();
  const tree = vscode.window.createTreeView("newsDigest.notes", {
    treeDataProvider: provider,
  });
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
  status.text = "News Digest";
  status.show();

  async function reload() {
    const got = await getClient(context);
    if (!got) {
      provider.refresh([{ kind: "message", label: "Configure token + inbox" }]);
      return;
    }
    const { client, inboxId } = got;
    try {
      const [unread, all, stories, sync] = await Promise.all([
        client.catchupUnread(inboxId),
        client.listNotes(inboxId, false),
        client.catchupStories(inboxId),
        client.syncStatus(),
      ]);
      if (sync.last_error) {
        status.text = `News Digest: ${sync.last_error}`;
        status.backgroundColor = new vscode.ThemeColor("statusBarItem.errorBackground");
      } else {
        status.text = `News Digest: ${unread.notes.length} unread`;
        status.backgroundColor = undefined;
      }
      tree.badge =
        unread.notes.length > 0
          ? { value: unread.notes.length, tooltip: "Unread notes" }
          : undefined;

      provider.refresh([
        {
          kind: "section",
          label: "Unread",
          children: unread.notes.map((n) => ({
            kind: "note" as const,
            note: n,
            unread: true,
          })),
        },
        {
          kind: "section",
          label: "Stories",
          children: stories.stories.map((s) => ({
            kind: "story" as const,
            id: s.story.id,
            title: s.story.title,
            notes: s.new_notes,
          })),
        },
        {
          kind: "section",
          label: "All notes",
          children: all.notes.map((n) => ({ kind: "note" as const, note: n })),
        },
      ]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      status.text = `News Digest: error`;
      provider.refresh([{ kind: "message", label: msg }]);
    }
  }

  context.subscriptions.push(
    tree,
    status,
    vscode.commands.registerCommand("newsDigest.refresh", () => reload()),
    vscode.commands.registerCommand("newsDigest.pull", async () => {
      const got = await getClient(context);
      if (!got) return;
      await got.client.pull();
      await reload();
    }),
    vscode.commands.registerCommand("newsDigest.setToken", async () => {
      const token = await vscode.window.showInputBox({
        prompt: "Vault token (ndv_…)",
        password: true,
        ignoreFocusOut: true,
      });
      if (token) {
        await context.secrets.store(TOKEN_KEY, token);
        await reload();
      }
    }),
    vscode.commands.registerCommand("newsDigest.bindInbox", async () => {
      const token = await context.secrets.get(TOKEN_KEY);
      const vaultUrl =
        vscode.workspace.getConfiguration("newsDigest").get<string>("vaultUrl") ??
        "http://127.0.0.1:8787";
      if (!token) {
        vscode.window.showErrorMessage("Set vault token first");
        return;
      }
      const client = new VaultClient(vaultUrl, token);
      const { inboxes } = await client.listInboxes();
      if (!inboxes.length) {
        vscode.window.showErrorMessage("No inboxes in Vault — create one in the web UI");
        return;
      }
      const pick = await vscode.window.showQuickPick(
        inboxes.map((i) => ({ label: i.name, description: i.id, id: i.id })),
        { placeHolder: "Bind inbox to this workspace" },
      );
      if (!pick) return;
      await vscode.workspace
        .getConfiguration("newsDigest")
        .update("inboxId", pick.id, vscode.ConfigurationTarget.Workspace);
      await reload();
    }),
    vscode.commands.registerCommand("newsDigest.openNote", async (noteId?: string) => {
      const got = await getClient(context);
      if (!got || !noteId) return;
      const { note } = await got.client.getNote(noteId);
      const text = extractNoteText(note.body);
      const doc = await vscode.workspace.openTextDocument({
        content: `# ${note.title}\n\nStatus: ${note.status}\n\n${text}\n`,
        language: "markdown",
      });
      await vscode.window.showTextDocument(doc, { preview: true });
    }),
    vscode.commands.registerCommand("newsDigest.markRead", async () => {
      const got = await getClient(context);
      if (!got) return;
      const id = await vscode.window.showInputBox({ prompt: "Note id" });
      if (!id) return;
      await got.client.markRead(id, true);
      await reload();
    }),
  );

  const poll = setInterval(() => void reload(), 60_000);
  context.subscriptions.push({ dispose: () => clearInterval(poll) });
  void reload();
  context.subscriptions.push(
    vscode.window.onDidChangeWindowState((s) => {
      if (s.focused) void reload();
    }),
  );
}

export function deactivate() {}
