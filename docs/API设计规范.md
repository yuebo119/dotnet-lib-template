# API 设计规范

> 适用范围：`src/` 下全部公开类型与成员。
> 分工：编码风格管实现形态（命名大小写、异步纪律、性能），本文件管**API 表面**（该不该暴露、怎么暴露、暴露后承担什么契约）。

## 1. 分层

公开成员分四层，新增 public 成员必须声明所属层。

| 层 | 判据 | 兼容义务 |
|---|---|---|
| **用户 API** | 调用方可直接完成业务操作 | SemVer 全量约束；XML doc 必须完整（首行说明能力边界） |
| **扩展点** | 第三方实现或覆写时需要 | 只增不改；默认实现必须可用 |
| **内部契约** | 生成代码与运行时共享，用户不应调用 | `[EditorBrowsable(Never)]` + doc 首行 `Internal contract: not a public API.`；加法不触发 MINOR，减法按 MAJOR |
| **非发布 API** | 不随包发布（`IsPackable=false`） | 不纳入快照与 SemVer |

为什么内部契约不标 `internal`：源生成代码在**用户程序集**编译，必须引用这些类型；`InternalsVisibleTo` 无法对"所有用户程序集"开口子。分层靠标注与快照分片，不靠可见性。

## 2. 命名

按优先级：

1. **能力动词 + 风险语义**：方法名必须让用户能判断"会不会过滤/会不会抛"。读入口区分 `Get*`（按主键/实体）与 `Query*`（原始 SQL）；更新终结符 `ExecuteUpdateAsync`/`ExecuteDeleteAsync` 对称。
2. **能力边界写进名字或文档**：通用能力不标注；单场景独有的必须在 XML doc 首行声明，且在不支持的入口抛 `NotSupportedException`，而不是等底层报错。
3. **禁用借用他库语义的名字**：新增命名不得假设调用方读过其他框架的文档；与既有生态撞名时给出本项目语义。

判定规则：**只有"用户按名字会选错调用"的命名才值得改**，纯优雅性不改。

## 3. 返回形态

| 场景 | 形态 | 理由 |
|---|---|---|
| 一切可等待操作 | `ValueTask<T>` / `ValueTask` | 热路径多数同步完成；`Task` 多一次分配 |
| 列表查询 | `ValueTask<List<T>>` | 调用方通常需要索引与计数 |
| 标量聚合 | 直接 `long`/`decimal`/`double`/`TValue?` | 与底层语义对齐并在文档声明空集行为 |
| 受影响行数 | `ValueTask<int>` / `ValueTask<long>` | 批量族用 long |
| builder 链式方法 | 返回自身 + `[MustUseReturnValue]` | 可变更语义必须在类型文档声明 |

约束：

- 公开 async 方法名以 `Async` 结尾。
- 不为"好看"把标量包进 `record`；需要多值返回时用元组。
- `ValueTask` 只能消费一次；可重复等待的场景在文档说明 `AsTask()`。

## 4. 异常契约

| 异常 | 使用场景 |
|---|---|
| `ArgumentNullException` / `ArgumentException` / `ArgumentOutOfRangeException` | 调用方输入非法，入口即抛 |
| `InvalidOperationException` | 对象状态不允许该操作 |
| `NotSupportedException` | 当前配置/形态不支持，且不可能静默降级 |
| 底层异常 | 执行层原样抛出，不包装、不改名 |

非协商项：

- 每个"不支持"组合必须在**入口**失败，且消息包含场景名与替代入口。
- 禁止用异常做正常流程（`TryGet` 形态优先）；重抛用 `throw;`。
- 内部契约类型抛出的异常属于实现细节，不进公共文档的异常表。

## 5. 准入流程

新增 public 成员前依次过五问：

1. **分层**：属于哪一层？内部契约必须标注 `[EditorBrowsable(Never)]` 且 doc 首行写 `Internal contract: not a public API.`
2. **已有入口**：能否用既有 API 组合完成？同一语义的入口数超过 3 个时，新入口必须给出"为什么既有入口不可替代"。
3. **能力边界**：全场景支持 / 部分支持（列出拒绝条件与入口守卫）/ 单场景独有（名字或 doc 必须体现）。
4. **文档三件**：XML doc 首行声明能力与过滤语义；API 参考文档对应条目；`CHANGELOG.md` 变更要点（新增 API 一行）。
5. **快照重录**：接入 API 快照工具后，新增或修改任何 public 成员须同提交更新基线。

### XML doc 三种标准模板

**原始 SQL/绕过过滤入口（过滤语义在第一句）**：

```csharp
/// <summary>原始入口，<b>不应用默认过滤</b>：调用方自行承担越权读取风险。
```

**内部契约类型（类型 doc 第一行）**：

```csharp
/// <summary>Internal contract: not a public API. Shared between generated code and the runtime; do not depend on it.
```

**能力受限入口（能力边界在第一句）**：

```csharp
/// <summary>仅用于预览；执行入口会抛 NotSupportedException。
```

### 门禁对照

| 门禁 | 覆盖条款 |
|---|---|
| 编译期分析器（`latest-all` + 警告即错误） | 命名、空检查、可释放字段、ValueTask 消费 |
| XML 文档强制（`GenerateDocumentationFile`） | 文档三件中的 doc 部分 |
| 包校验（`EnablePackageValidation`，首次发布后启用） | 分层：二进制破坏在 pack 时暴露 |
| 代码评审 checklist | 分层声明、入口收敛、能力边界 |
