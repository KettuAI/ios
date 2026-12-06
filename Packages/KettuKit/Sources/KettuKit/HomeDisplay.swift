import Foundation

/// 首页项目区域的展示布局偏好（多台电脑且范围为「全部」时生效）。
public enum HomeProjectLayout: String, Codable, CaseIterable, Hashable, Sendable {
  /// 先按电脑分组、再列各自项目（对齐桌面端侧边栏，默认）。
  case computer
  /// 所有电脑的项目平铺展示，每行附带电脑标识。
  case flat
}

/// 首页项目区域的排序方式偏好。
public enum HomeProjectSort: String, Codable, CaseIterable, Hashable, Sendable {
  /// 自定义拖拽顺序（按电脑分组时同步桌面端 project.order；平铺时存本机跨机顺序，默认）。
  case custom
  /// 按最近活跃时间倒序。
  case recent
  /// 按名称本地化字母顺序升序。
  case name
}

/// 首页展示偏好在本地 UserDefaults 中的持久化键，语义与 Android / HarmonyOS 三端保持一致。
public enum HomeDisplayStorageKeys {
  public static let hostOrder = "homeHostOrder"
  public static let projectLayout = "homeProjectLayout"
  public static let projectSort = "homeProjectSort"
  public static let showEmptyProjects = "homeShowEmptyProjects"
  public static let flatProjectOrder = "homeFlatProjectOrder"
}

/// 通用的本机顺序编排工具，供主机顺序与平铺跨机项目顺序复用。
/// 已保存的 ID 按既定顺序排在前面，未记录过的新项保持原有相对顺序接在末尾；
/// 移动操作只改写当前可见项所占槽位，其他账号或当前被过滤隐藏的项维持原位不丢失。
public enum HomeSequenceOrder {
  /// 按 `savedOrder` 对 `items` 进行稳定重排。
  public static func ordered<T>(_ items: [T], savedOrder: [String], id: (T) -> String) -> [T] {
    guard !savedOrder.isEmpty, items.count > 1 else { return items }
    var rank: [String: Int] = [:]
    rank.reserveCapacity(savedOrder.count)
    for (index, key) in savedOrder.enumerated() where rank[key] == nil {
      rank[key] = index
    }
    return items.enumerated()
      .sorted { lhs, rhs in
        let lr = rank[id(lhs.element)]
        let rr = rank[id(rhs.element)]
        switch (lr, rr) {
        case (let a?, let b?): return a != b ? a < b : lhs.offset < rhs.offset
        case (_?, nil): return true
        case (nil, _?): return false
        case (nil, nil): return lhs.offset < rhs.offset
        }
      }
      .map(\.element)
  }

  /// 执行一次 SwiftUI `onMove(fromOffsets:toOffset:)` 风格的重排，返回更新后的全量保存序列。
  public static func move(
    from source: IndexSet,
    to destination: Int,
    shownIds: [String],
    savedOrder: [String]
  ) -> [String] {
    guard !shownIds.isEmpty else { return savedOrder }
    var reordered = shownIds
    let validSource = IndexSet(source.filter { $0 >= 0 && $0 < reordered.count })
    guard !validSource.isEmpty else { return savedOrder }
    let clampedDestination = max(0, min(destination, reordered.count))
    let moving = validSource.map { reordered[$0] }
    let removedBeforeDestination = validSource.count { $0 < clampedDestination }
    for index in validSource.sorted(by: >) {
      reordered.remove(at: index)
    }
    let insertAt = max(0, min(clampedDestination - removedBeforeDestination, reordered.count))
    reordered.insert(contentsOf: moving, at: insertAt)
    return merge(shownReordered: reordered, savedOrder: savedOrder)
  }

  /// 将当前可见顺序作为自定义顺序种子写入全量序列（例如从 Recent / Name 切入平铺拖拽时避免视觉跳变）。
  public static func seed(shownIds: [String], savedOrder: [String]) -> [String] {
    merge(shownReordered: shownIds, savedOrder: savedOrder)
  }

  /// 从保存序列中移除不再需要的 ID（如删除主机时清理）。
  public static func removing(_ removedId: String, from savedOrder: [String]) -> [String] {
    savedOrder.filter { $0 != removedId }
  }

  /// 将重排后的可见 ID 列表回填进原有全量序列的对应槽位，保留隐藏项原本的相对位置。
  private static func merge(shownReordered: [String], savedOrder: [String]) -> [String] {
    var all: [String] = []
    var seen: Set<String> = []
    for id in savedOrder where seen.insert(id).inserted {
      all.append(id)
    }
    for id in shownReordered where seen.insert(id).inserted {
      all.append(id)
    }
    let shownSet = Set(shownReordered)
    var iterator = shownReordered.makeIterator()
    for index in all.indices where shownSet.contains(all[index]) {
      if let next = iterator.next() {
        all[index] = next
      }
    }
    return all
  }
}

/// 首页项目排序用的轻量元数据描述符，解耦 UI 层与排序算法便于单元测试。
public struct HomeSortableProject: Equatable, Sendable {
  public let id: String
  public let isNoProject: Bool
  public let name: String
  public let updatedAt: Double

  public init(id: String, isNoProject: Bool, name: String, updatedAt: Double) {
    self.id = id
    self.isNoProject = isNoProject
    self.name = name
    self.updatedAt = updatedAt
  }
}

/// 首页项目与主机排序算法集合。
public enum HomeProjectSorter {
  /// 按指定排序策略重排单个项目集合（可用于单主机分组内或平铺全列表）。
  /// - Parameters:
  ///   - items: 待排序项目。
  ///   - sort: 排序策略。
  ///   - keepNoProjectFirstInCustom: 自定义顺序下是否将 `No project` 固定置于首位（按电脑分组时为 `true`，多机平铺时为 `false`）。
  ///   - descriptor: 提取排序所需字段。
  public static func sortProjects<T>(
    _ items: [T],
    by sort: HomeProjectSort,
    keepNoProjectFirstInCustom: Bool,
    descriptor: (T) -> HomeSortableProject
  ) -> [T] {
    guard items.count > 1 else { return items }
    let indexed = items.enumerated().map { ($0.offset, $0.element, descriptor($0.element)) }
    switch sort {
    case .custom:
      guard keepNoProjectFirstInCustom else { return items }
      return indexed.sorted { lhs, rhs in
        if lhs.2.isNoProject != rhs.2.isNoProject { return lhs.2.isNoProject }
        return lhs.0 < rhs.0
      }.map(\.1)
    case .recent:
      return indexed.sorted { lhs, rhs in
        if lhs.2.updatedAt != rhs.2.updatedAt { return lhs.2.updatedAt > rhs.2.updatedAt }
        return lhs.0 < rhs.0
      }.map(\.1)
    case .name:
      return indexed.sorted { lhs, rhs in
        if lhs.2.isNoProject != rhs.2.isNoProject { return lhs.2.isNoProject }
        let cmp = lhs.2.name.localizedStandardCompare(rhs.2.name)
        if cmp != .orderedSame { return cmp == .orderedAscending }
        return lhs.0 < rhs.0
      }.map(\.1)
    }
  }

  /// 按指定排序策略重排主机分组顺序。
  /// `.custom` 保持本机自定义主机顺序；`.recent` 按主机下最近活跃时间降序；`.name` 按主机名升序。
  public static func sortHosts<T>(
    _ hosts: [T],
    by sort: HomeProjectSort,
    name: (T) -> String,
    latestActivity: (T) -> Double
  ) -> [T] {
    guard hosts.count > 1 else { return hosts }
    let indexed = hosts.enumerated().map { ($0.offset, $0.element) }
    switch sort {
    case .custom:
      return hosts
    case .recent:
      return indexed.sorted { lhs, rhs in
        let la = latestActivity(lhs.1)
        let ra = latestActivity(rhs.1)
        if la != ra { return la > ra }
        return lhs.0 < rhs.0
      }.map(\.1)
    case .name:
      return indexed.sorted { lhs, rhs in
        let cmp = name(lhs.1).localizedStandardCompare(name(rhs.1))
        if cmp != .orderedSame { return cmp == .orderedAscending }
        return lhs.0 < rhs.0
      }.map(\.1)
    }
  }
}
