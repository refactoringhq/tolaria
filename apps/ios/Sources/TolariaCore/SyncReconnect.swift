/// Only a real reconnect can advance a pending transport retry. Initial
/// connectivity, manual work and non-network failures keep their normal policy.
struct SyncReconnect {
    private var offline = false

    mutating func observe(online: Bool, schedule: SyncSchedule, record: SyncRecord) -> Bool {
        defer { offline = !online }
        guard offline, online, schedule.idle != nil else { return false }
        return record.status == .failed && record.error == .retry
    }
}
