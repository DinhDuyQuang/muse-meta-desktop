import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { MuseApi } from '../shared/ipc';

function on(channel: string, cb: (...args: any[]) => void): () => void {
  const listener = (_e: IpcRendererEvent, ...args: any[]) => cb(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: MuseApi = {
  host: {
    state: () => ipcRenderer.invoke('host:state'),
    start: () => ipcRenderer.invoke('host:start'),
    restart: () => ipcRenderer.invoke('host:restart'),
    stop: () => ipcRenderer.invoke('host:stop'),
    stderr: () => ipcRenderer.invoke('host:stderr'),
    onState: (cb) => on('host:state', cb),
    capabilities: () => ipcRenderer.invoke('host:capabilities'),
    onCapabilities: (cb) => on('host:capabilities', cb),
  },
  msp: {
    call: (method, params, opts) => ipcRenderer.invoke('msp:call', method, params, opts ?? {}),
    onNotification: (cb) => on('msp:notification', cb),
    onServerRequest: (cb) => on('msp:serverRequest', cb),
    activity: () => ipcRenderer.invoke('msp:activity'),
  },
  sessions: {
    trash: (req) => ipcRenderer.invoke('sessions:trash', req),
  },
  trash: {
    list: () => ipcRenderer.invoke('trash:list'),
    restore: (id) => ipcRenderer.invoke('trash:restore', id),
    purge: (id) => ipcRenderer.invoke('trash:purge', id),
    empty: () => ipcRenderer.invoke('trash:empty'),
    onChanged: (cb) => on('trash:changed', cb),
  },
  cli: {
    locate: () => ipcRenderer.invoke('cli:locate'),
    files: () => ipcRenderer.invoke('cli:files'),
    openTerminal: (req) => ipcRenderer.invoke('cli:openTerminal', req),
    exportSession: (req) => ipcRenderer.invoke('cli:export', req),
    installCommand: () => ipcRenderer.invoke('cli:installCommand'),
    checkUpdate: () => ipcRenderer.invoke('cli:checkUpdate'),
    update: () => ipcRenderer.invoke('cli:update'),
  },
  prefs: {
    get: () => ipcRenderer.invoke('prefs:get'),
    set: async (patch) => (await ipcRenderer.invoke('prefs:set', patch)).next,
    onChanged: (cb) => on('prefs:changed', cb),
    path: () => ipcRenderer.invoke('prefs:path'),
  },
  admin: {
    skillsList: (ws) => ipcRenderer.invoke('admin:skillsList', ws),
    skillsPreview: (url) => ipcRenderer.invoke('admin:skillsPreview', url),
    skillsInstall: (req) => ipcRenderer.invoke('admin:skillsInstall', req),
    skillSet: (id, action, scope, ws) => ipcRenderer.invoke('admin:skillSet', id, action, scope, ws),
    skillRemove: (row, ws) => ipcRenderer.invoke('admin:skillRemove', row, ws),
    mcpList: (ws) => ipcRenderer.invoke('admin:mcpList', ws),
    mcpSave: (req) => ipcRenderer.invoke('admin:mcpSave', req),
    mcpRemove: (name, scope, ws) => ipcRenderer.invoke('admin:mcpRemove', name, scope, ws),
    pluginsList: () => ipcRenderer.invoke('admin:pluginsList'),
    pluginOp: (op) => ipcRenderer.invoke('admin:pluginOp', op),
    hooksList: () => ipcRenderer.invoke('admin:hooksList'),
  },
  dialog: {
    pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
    pickImage: () => ipcRenderer.invoke('dialog:pickImage'),
    pickAttachment: () => ipcRenderer.invoke('dialog:pickAttachment'),
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    showItemInFolder: (p) => ipcRenderer.invoke('shell:showItemInFolder', p),
    copy: (t) => ipcRenderer.invoke('shell:copy', t),
  },
  clipboard: {
    state: () => ipcRenderer.invoke('clipboard:state'),
    readText: () => ipcRenderer.invoke('clipboard:readText'),
    readImage: () => ipcRenderer.invoke('clipboard:readImage'),
  },
  fs: {
    isDirectory: (p) => ipcRenderer.invoke('fs:isDirectory', p),
    gitBranch: (p) => ipcRenderer.invoke('fs:gitBranch', p),
    listDir: (root, rel) => ipcRenderer.invoke('fs:listDir', root, rel),
    searchFiles: (root, query, force) => ipcRenderer.invoke('fs:searchFiles', root, query, force === true),
    projectIcon: (root) => ipcRenderer.invoke('fs:projectIcon', root),
    pathForFile: (file) => webUtils.getPathForFile(file),
  },
  git: {
    status: (root) => ipcRenderer.invoke('git:status', root),
    diff: (root, req) => ipcRenderer.invoke('git:diff', root, req),
  },
  telemetry: {
    snapshot: (limit) => ipcRenderer.invoke('telemetry:snapshot', limit),
    clear: () => ipcRenderer.invoke('telemetry:clear'),
  },
  memory: {
    list: (filter) => ipcRenderer.invoke('memory:list', filter),
    create: (input) => ipcRenderer.invoke('memory:create', input),
    update: (id, patch) => ipcRenderer.invoke('memory:update', id, patch),
    remove: (id) => ipcRenderer.invoke('memory:remove', id),
    select: (req) => ipcRenderer.invoke('memory:select', req),
  },
  rag: {
    indexSession: (req) => ipcRenderer.invoke('rag:indexSession', req),
    search: (req) => ipcRenderer.invoke('rag:search', req),
    listSessions: () => ipcRenderer.invoke('rag:listSessions'),
    setExcluded: (sessionId, excluded) => ipcRenderer.invoke('rag:setExcluded', sessionId, excluded),
    deleteSession: (sessionId) => ipcRenderer.invoke('rag:deleteSession', sessionId),
    clearAll: () => ipcRenderer.invoke('rag:clearAll'),
    stats: () => ipcRenderer.invoke('rag:stats'),
  },
  cache: {
    list: () => ipcRenderer.invoke('cache:list'),
    refreshSummary: (root, label) => ipcRenderer.invoke('cache:refreshSummary', root, label),
    clearScope: (scopeId) => ipcRenderer.invoke('cache:clearScope', scopeId),
  },
  secrets: {
    filePath: () => ipcRenderer.invoke('secrets:filePath'),
    list: () => ipcRenderer.invoke('secrets:list'),
    set: (req) => ipcRenderer.invoke('secrets:set', req),
    remove: (name) => ipcRenderer.invoke('secrets:remove', name),
    test: (name) => ipcRenderer.invoke('secrets:test', name),
    openFolder: () => ipcRenderer.invoke('secrets:openFolder'),
  },
  github: {
    status: () => ipcRenderer.invoke('github:status'),
    connect: (opts) => ipcRenderer.invoke('github:connect', opts),
    connectPat: (token) => ipcRenderer.invoke('github:connectPat', token),
    disconnect: () => ipcRenderer.invoke('github:disconnect'),
    repos: () => ipcRenderer.invoke('github:repos'),
    branches: (owner, repo) => ipcRenderer.invoke('github:branches', owner, repo),
    commits: (owner, repo, branch) => ipcRenderer.invoke('github:commits', owner, repo, branch),
    pulls: (owner, repo) => ipcRenderer.invoke('github:pulls', owner, repo),
    issues: (owner, repo) => ipcRenderer.invoke('github:issues', owner, repo),
    checks: (owner, repo, ref) => ipcRenderer.invoke('github:checks', owner, repo, ref),
    mergePull: (owner, repo, number) => ipcRenderer.invoke('github:mergePull', owner, repo, number),
    closeIssue: (owner, repo, number) => ipcRenderer.invoke('github:closeIssue', owner, repo, number),
    clone: (cloneUrl, repoName) => ipcRenderer.invoke('github:clone', cloneUrl, repoName),
  },
  voice: {
    transcribe: (wav) => ipcRenderer.invoke('voice:transcribe', wav),
  },
  media: {
    registerVideo: (p) => ipcRenderer.invoke('media:registerVideo', p),
    uploadVideo: (token, sessionId) => ipcRenderer.invoke('media:uploadVideo', token, sessionId),
    resolve: (sessionId, candidates) => ipcRenderer.invoke('media:resolve', sessionId, candidates),
    saveAs: (sessionId, p) => ipcRenderer.invoke('media:saveAs', sessionId, p),
    copyImage: (sessionId, p) => ipcRenderer.invoke('media:copyImage', sessionId, p),
    openArtifact: (sessionId, p) => ipcRenderer.invoke('media:openArtifact', sessionId, p),
    saveToolImage: (sessionId, itemId, ref, name) => ipcRenderer.invoke('media:saveToolImage', sessionId, itemId, ref, name),
  },
  imageVersions: {
    chain: (sessionId, p) => ipcRenderer.invoke('image:chain', sessionId, p),
    begin: (sessionId, p, prompt) => ipcRenderer.invoke('image:editBegin', sessionId, p, prompt),
    setRun: (id, run) => ipcRenderer.invoke('image:setRun', id, run),
    complete: (id, candidates) => ipcRenderer.invoke('image:complete', id, candidates),
    fail: (id, error) => ipcRenderer.invoke('image:fail', id, error),
    copySource: (id) => ipcRenderer.invoke('image:copySource', id),
    saveSource: (id) => ipcRenderer.invoke('image:saveSource', id),
  },
  docker: {
    status: () => ipcRenderer.invoke('docker:status'),
    applyMounts: () => ipcRenderer.invoke('docker:applyMounts'),
    openComposeDir: () => ipcRenderer.invoke('docker:openComposeDir'),
  },
  audit: {
    read: (limit) => ipcRenderer.invoke('audit:read', limit),
    openFolder: () => ipcRenderer.invoke('audit:openFolder'),
  },
  db: {
    status: () => ipcRenderer.invoke('db:status'),
    backupNow: () => ipcRenderer.invoke('db:backupNow'),
    restoreBackup: (name) => ipcRenderer.invoke('db:restoreBackup', name),
    resetBroken: () => ipcRenderer.invoke('db:resetBroken'),
    reopen: () => ipcRenderer.invoke('db:reopen'),
    openFolder: () => ipcRenderer.invoke('db:openFolder'),
  },
  chat: {
    generalDir: () => ipcRenderer.invoke('chat:generalDir'),
    analysisDir: () => ipcRenderer.invoke('chat:analysisDir'),
  },
  analysis: {
    history: (itemId) => ipcRenderer.invoke('analysis:history', itemId),
    begin: (itemId, prompt) => ipcRenderer.invoke('analysis:begin', itemId, prompt),
    setRun: (id, run) => ipcRenderer.invoke('analysis:setRun', id, run),
    complete: (id, content) => ipcRenderer.invoke('analysis:complete', id, content),
    fail: (id, error) => ipcRenderer.invoke('analysis:fail', id, error),
  },
  previews: {
    get: (ids) => ipcRenderer.invoke('previews:get', ids),
    put: (id, preview) => ipcRenderer.invoke('previews:put', id, preview),
  },
  paths: {
    get: () => ipcRenderer.invoke('paths:get'),
  },
  library: {
    list: (filter) => ipcRenderer.invoke('library:list', filter ?? {}),
    get: (id) => ipcRenderer.invoke('library:get', id),
    addFromDialog: () => ipcRenderer.invoke('library:addFromDialog'),
    addPaths: (paths) => ipcRenderer.invoke('library:addPaths', paths),
    rename: (id, name) => ipcRenderer.invoke('library:rename', id, name),
    setTags: (id, tags) => ipcRenderer.invoke('library:setTags', id, tags),
    remove: (id) => ipcRenderer.invoke('library:remove', id),
    refs: (id) => ipcRenderer.invoke('library:refs', id),
    addBytes: (name, mime, base64) => ipcRenderer.invoke('library:addBytes', name, mime, base64),
    buildPayload: (ids, sessionId) => ipcRenderer.invoke('library:buildPayload', ids, sessionId),
    addRefs: (ids, sessionId, turnId) => ipcRenderer.invoke('library:addRefs', ids, sessionId, turnId),
    replaceContent: (id) => ipcRenderer.invoke('library:replaceContent', id),
  },
  storage: {
    summary: () => ipcRenderer.invoke('storage:summary'),
    plan: (group) => ipcRenderer.invoke('storage:plan', group),
    clear: (group, ids) => ipcRenderer.invoke('storage:clear', group, ids),
    exportDb: () => ipcRenderer.invoke('storage:export'),
    integrity: () => ipcRenderer.invoke('storage:integrity'),
  },
  temp: {
    list: () => ipcRenderer.invoke('temp:list'),
    remove: (id) => ipcRenderer.invoke('temp:remove', id),
    cleanup: () => ipcRenderer.invoke('temp:cleanup'),
  },
  app: {
    version: () => ipcRenderer.invoke('app:version'),
    onNotice: (cb) => on('app:notice', cb),
  },
};

contextBridge.exposeInMainWorld('muse', api);
