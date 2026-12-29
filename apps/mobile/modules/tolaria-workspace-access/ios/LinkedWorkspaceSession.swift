import Foundation

struct LinkedWorkspaceState: Codable {
  var version = 1
  var bookmark: Data
  var baseline: [String: String]
  var identity: LinkedFolderIdentity?
}

struct LinkedWorkspaceSession {
  let cache: URL
  let stateFile: URL
  var requestDownload: (URL) -> Void = defaultWorkspaceDownloadRequest

  var isLinked: Bool { FileManager.default.fileExists(atPath: stateFile.path) }

  func connect(source: URL) throws {
    guard !isLinked, !FileManager.default.fileExists(atPath: cache.path) else {
      throw LinkedWorkspaceError.invalidState
    }
    guard !cache.path.hasPrefix(source.path + "/"), !source.path.hasPrefix(cache.path + "/") else {
      throw LinkedWorkspaceError.invalidState
    }
    try withLinkedWorkspaceAccess(source, requestDownload: requestDownload) { coordinated, bookmark in
      let identity = try LinkedFolderIdentity(coordinated)
      let tree = LinkedWorkspaceTree(root: coordinated, deferDownloads: true, requestDownload: requestDownload)
      let entries = try tree.snapshot()
      try FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
      try LinkedWorkspaceTree(root: cache).apply(entries, previous: [:], source: tree)
      try save(LinkedWorkspaceState(bookmark: bookmark, baseline: entries, identity: identity))
    }
  }

  /// Returns true only when incoming changes modified the app's working copy.
  func sync() throws -> Bool {
    try withState { state, external in
      let local = LinkedWorkspaceTree(root: cache)
      let before = try local.snapshot()
      let publication = LinkedConflictPublication(stateFile: stateFile)
      if publication.pending {
        state.baseline = try publication.apply(local: local, remote: external)
        try save(state)
        try publication.finish()
        return before != state.baseline
      }
      let remote = try external.snapshot()
      let plan = try LinkedWorkspacePlan(base: state.baseline, local: before, external: remote)
      // Keep the old baseline until BOTH sides finish so a crash is retryable.
      try external.apply(plan.merged, previous: remote, source: local)
      try local.apply(plan.merged, previous: before, source: external)
      state.baseline = plan.merged
      return before != plan.merged
    }
  }

  func withState<T>(_ action: (inout LinkedWorkspaceState, LinkedWorkspaceTree) throws -> T) throws -> T {
    workspaceMutationLock.lock()
    defer { workspaceMutationLock.unlock() }
    var state = try JSONDecoder().decode(LinkedWorkspaceState.self, from: Data(contentsOf: stateFile))
    guard state.version == 1 else { throw LinkedWorkspaceError.invalidState }
    var stale = false
    let source = try URL(resolvingBookmarkData: state.bookmark, options: .withoutUI, bookmarkDataIsStale: &stale)
    let current = stale ? nil : state.bookmark
    return try withLinkedWorkspaceAccess(
      source, bookmark: current, requestDownload: requestDownload
    ) { coordinated, bookmark in
      let liveIdentity = try LinkedFolderIdentity(coordinated)
      if let expected = state.identity {
        guard expected == liveIdentity else { throw WorkspaceFileError.externalChange }
      } else if !stale {
        state.identity = liveIdentity
      }
      // A conflict can interrupt the merge. Retain the renewed grant with the
      // previous baseline so opening the review does not need another renewal.
      if stale {
        state.bookmark = bookmark
        try save(state)
      }
      let external = LinkedWorkspaceTree(root: coordinated, deferDownloads: true, requestDownload: requestDownload)
      let result = try action(&state, external)
      try save(state)
      return result
    }
  }

  func save(_ state: LinkedWorkspaceState) throws {
    let directory = stateFile.deletingLastPathComponent()
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    try JSONEncoder().encode(state).write(to: stateFile, options: .atomic)
  }
}

/// The provider may replace a directory at the same path while a writer
/// waits its turn. Read fresh attributes on each side of coordination.
struct LinkedFolderIdentity: Codable, Equatable {
  let volume: UInt64
  let inode: UInt64

  init(_ url: URL) throws {
    let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
    guard attributes[.type] as? FileAttributeType == .typeDirectory,
          let volume = attributes[.systemNumber] as? NSNumber,
          let inode = attributes[.systemFileNumber] as? NSNumber else {
      throw WorkspaceFileError.externalChange
    }
    self.volume = volume.uint64Value
    self.inode = inode.uint64Value
  }
}

private func withLinkedWorkspaceAccess<T>(
  _ root: URL,
  bookmark: Data? = nil,
  requestDownload: (URL) -> Void = defaultWorkspaceDownloadRequest,
  action: (URL, Data) throws -> T
) throws -> T {
  let scoped = root.startAccessingSecurityScopedResource()
  defer { if scoped { root.stopAccessingSecurityScopedResource() } }
  try requireWorkspaceMutationRoot(root)
  let identity = try LinkedFolderIdentity(root)
  // Creating a bookmark can call File Provider synchronously. Finish that
  // request before asking for exclusive access to the provider directory.
  let grant = try bookmark ?? root.bookmarkData(options: .minimalBookmark)
  var error: NSError?
  var result: Result<T, Error>?
  NSFileCoordinator().coordinate(writingItemAt: root, options: [], error: &error) { coordinated in
    result = Result {
      guard try LinkedFolderIdentity(coordinated) == identity else { throw WorkspaceFileError.externalChange }
      try requireWorkspaceMutationRoot(coordinated)
      return try action(coordinated, grant)
    }
  }
  if let error { throw error }
  guard let result else { throw WorkspaceFileError.coordinationFailed }
  do {
    return try result.get()
  } catch let pending as LinkedWorkspaceDownloadRequired {
    // Request downloads after releasing the exclusive write barrier so File Provider can materialize them.
    pending.items.forEach(requestDownload)
    throw WorkspaceFileError.coordinationFailed
  }
}
