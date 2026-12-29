import CryptoKit
import Darwin
import Foundation

struct LinkedWorkspaceDownloadRequired: Error {
  let items: [URL]
}

struct LinkedWorkspaceTree {
  let root: URL
  var deferDownloads = false
  var requestDownload: (URL) -> Void = defaultWorkspaceDownloadRequest

  func snapshot() throws -> [String: String] {
    try requireWorkspaceMutationRoot(root)
    if case .pending(let rootPending) = try inspectEntry(at: root) {
      try failPendingDownloads([rootPending])
    }
    var failure: Error?
    let entries = try entryEnumerator(onError: { failure = $0 })
    let scan = try scanEntries(entries)
    if let failure { throw failure }
    if !scan.pendingDownloads.isEmpty { try failPendingDownloads(scan.pendingDownloads) }
    return scan.result
  }

  private func scanEntries(
    _ entries: FileManager.DirectoryEnumerator
  ) throws -> (result: [String: String], pendingDownloads: [URL]) {
    let prefix = root.standardizedFileURL.path + "/"
    var result: [String: String] = [:]
    var pendingDownloads: [URL] = []
    for case let url as URL in entries {
      if isIgnoredWorkspaceEntry(url.lastPathComponent) {
        entries.skipDescendants()
        continue
      }
      let path = try relativePath(for: url, prefix: prefix)
      if let digest = try snapshotEntry(path, pendingDownloads: &pendingDownloads) {
        result[path] = digest
      }
    }
    return (result, pendingDownloads)
  }

  func fingerprint(_ path: String) throws -> String? {
    let file = try workspaceFileURL(root: root, path: path)
    switch try inspectEntry(at: file) {
    case .missing:
      return nil
    case .pending(let pending):
      try failPendingDownloads([pending])
    case .ready(let values):
      return try digest(for: file, values: values)
    }
  }

  func apply(_ desired: [String: String], previous: [String: String], source: LinkedWorkspaceTree) throws {
    let removals = previous.keys.filter { needsRemoval(previous[$0], desired[$0]) }.sorted { $0.count > $1.count }
    try preflightDirectoryRemovals(removals, previous: previous)
    for path in removals { try remove(path, expected: previous[path]) }
    for path in desired.keys.sorted() where previous[path] != desired[path] {
      guard let value = desired[path] else { continue }
      let expected = removals.contains(path) ? nil : previous[path]
      try copy(path, value: value, expected: expected, source: source)
    }
  }

  private func entryEnumerator(onError: @escaping (Error) -> Void) throws -> FileManager.DirectoryEnumerator {
    let keys: [URLResourceKey] = [
      .isDirectoryKey, .isRegularFileKey, .isSymbolicLinkKey, .ubiquitousItemDownloadingStatusKey
    ]
    guard let entries = FileManager.default.enumerator(
      at: root,
      includingPropertiesForKeys: keys,
      errorHandler: { _, error in
        onError(error)
        return false
      }
    ) else { throw WorkspaceFileError.coordinationFailed }
    return entries
  }

  private func relativePath(for url: URL, prefix: String) throws -> String {
    let absolute = url.standardizedFileURL.path
    guard absolute.hasPrefix(prefix) else { throw WorkspaceFileError.invalidPath }
    return String(absolute.dropFirst(prefix.count))
  }

  private func snapshotEntry(_ path: String, pendingDownloads: inout [URL]) throws -> String? {
    let file = try workspaceFileURL(root: root, path: path)
    switch try inspectEntry(at: file) {
    case .missing:
      return nil
    case .pending(let pending):
      pendingDownloads.append(pending)
      return nil
    case .ready(let values):
      guard pendingDownloads.isEmpty else { return nil }
      return try digest(for: file, values: values)
    }
  }

  private func preflightDirectoryRemovals(_ removals: [String], previous: [String: String]) throws {
    let removedPaths = Set(removals)
    for path in removals where previous[path] == "directory" {
      let file = try workspaceFileURL(root: root, path: path)
      guard FileManager.default.fileExists(atPath: file.path) else { continue }
      let children = try FileManager.default.contentsOfDirectory(atPath: file.path)
      let surviving = children.filter { !removedPaths.contains("\(path)/\($0)") }
      if !surviving.isEmpty { try verifyRemovableMetadata(surviving, in: file) }
    }
  }

  private func digest(for file: URL, values: URLResourceValues) throws -> String {
    guard values.isSymbolicLink != true else { throw WorkspaceFileError.symbolicLink }
    if values.isDirectory == true { return "directory" }
    guard values.isRegularFile == true else { throw WorkspaceFileError.invalidPath }
    return try linkedWorkspaceDigest(Data(contentsOf: file, options: .mappedIfSafe))
  }

  private func failPendingDownloads(_ items: [URL]) throws -> Never {
    if deferDownloads { throw LinkedWorkspaceDownloadRequired(items: items) }
    items.forEach(requestDownload)
    throw WorkspaceFileError.coordinationFailed
  }

  private func remove(_ path: String, expected: String?) throws {
    guard try fingerprint(path) == expected else { throw LinkedWorkspaceError.conflict }
    let file = try workspaceFileURL(root: root, path: path)
    if expected == "directory" {
      try removeDirectory(file)
    } else {
      try FileManager.default.removeItem(at: file)
    }
  }

  private func removeDirectory(_ directory: URL) throws {
    let remaining = try FileManager.default.contentsOfDirectory(atPath: directory.path)
    if !remaining.isEmpty {
      try verifyRemovableMetadata(remaining, in: directory)
      try unlinkMetadata(remaining, in: directory)
    }
    if rmdir(directory.path) != 0 {
      throw errno == ENOTEMPTY || errno == EEXIST ? LinkedWorkspaceError.conflict : WorkspaceFileError.externalChange
    }
  }

  private func unlinkMetadata(_ names: [String], in directory: URL) throws {
    for name in names {
      let child = directory.appendingPathComponent(name)
      if unlink(child.path) != 0, errno != ENOENT {
        throw WorkspaceFileError.externalChange
      }
    }
  }

  private func verifyRemovableMetadata(_ names: [String], in directory: URL) throws {
    var hasIgnoredSubtree = false
    for name in names {
      let lower = name.lowercased()
      if lower == ".ds_store" {
        let child = directory.appendingPathComponent(name)
        let values = try workspaceItemValues(child)
        guard values?.isSymbolicLink != true, values?.isRegularFile == true else {
          throw WorkspaceFileError.externalChange
        }
      } else if isIgnoredWorkspaceEntry(lower) {
        hasIgnoredSubtree = true
      } else {
        throw LinkedWorkspaceError.conflict
      }
    }
    if hasIgnoredSubtree { throw WorkspaceFileError.externalChange }
  }

  private func copy(_ path: String, value: String, expected: String?, source: LinkedWorkspaceTree) throws {
    guard try fingerprint(path) == expected else { throw LinkedWorkspaceError.conflict }
    let destination = try workspaceFileURL(root: root, path: path)
    if value == "directory" {
      try FileManager.default.createDirectory(at: destination, withIntermediateDirectories: false)
      return
    }
    let origin = try workspaceFileURL(root: source.root, path: path)
    let data = try Data(contentsOf: origin, options: .mappedIfSafe)
    guard linkedWorkspaceDigest(data) == value else { throw LinkedWorkspaceError.conflict }
    try data.write(to: destination, options: .atomic)
  }
}

private enum InspectedEntry {
  case missing
  case pending(URL)
  case ready(URLResourceValues)
}

private func inspectEntry(at file: URL) throws -> InspectedEntry {
  // An evicted iCloud file must never look like a user deletion in the merge.
  if file.lastPathComponent.hasPrefix("."), file.pathExtension.lowercased() == "icloud" {
    return .pending(file)
  }
  guard let values = try workspaceItemValues(file) else { return .missing }
  if linkedWorkspaceRequiresDownload(values.ubiquitousItemDownloadingStatus) {
    return .pending(file)
  }
  return .ready(values)
}

func defaultWorkspaceDownloadRequest(_ url: URL) {
  try? FileManager.default.startDownloadingUbiquitousItem(at: url)
}

private func isIgnoredWorkspaceEntry(_ name: String) -> Bool {
  [".git", "node_modules", ".ds_store"].contains(name.lowercased())
}

private func needsRemoval(_ previous: String?, _ desired: String?) -> Bool {
  desired == nil || (previous == "directory") != (desired == "directory")
}

private func linkedWorkspaceDigest(_ data: Data) -> String {
  SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
}

func linkedWorkspaceRequiresDownload(_ status: URLUbiquitousItemDownloadingStatus?) -> Bool {
  status != nil && status != .current
}

private func workspaceItemValues(_ file: URL) throws -> URLResourceValues? {
  let keys: Set<URLResourceKey> = [
    .isDirectoryKey, .isRegularFileKey, .isSymbolicLinkKey, .ubiquitousItemDownloadingStatusKey
  ]
  do {
    return try file.resourceValues(forKeys: keys)
  } catch let error as NSError where error.domain == NSCocoaErrorDomain && error.code == NSFileReadNoSuchFileError {
    return nil
  }
}
