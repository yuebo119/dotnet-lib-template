# TemplateProject

一句话说明这个库解决什么问题，面向谁。

## 安装

```bash
dotnet add package TemplateProject
```

## 用法

```csharp
using TemplateProject;

var text = Greeter.Greet("世界");
```

## 构建与测试

```bash
dotnet build -c Release -warnaserror
dotnet run --project test/TemplateProject.Tests -c Release
```

要求 .NET SDK 11.0.100 或同 feature band 的补丁版（见 `global.json`）。

## 项目规范

- 提交与发布：`docs/项目规范.md`
- API 设计：`docs/API设计规范.md`
- 变更日志：`CHANGELOG.md`

## 许可

Apache-2.0，见 `LICENSE`。
