using TemplateProject;

// AOT 探针：调用库的公开入口，确保裁剪与 AOT 编译后仍可运行。
// 新增公开类型或依赖反射的 API 时，先在这里加调用点再进 CI。
Console.WriteLine(Greeter.Greet("AOT"));
