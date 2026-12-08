namespace TemplateProject;

/// <summary>模板占位类型：验证构建、测试与打包链路，替换为真实 API 后可删除。</summary>
public static class Greeter
{
    /// <summary>返回带名字的问候文本。</summary>
    /// <param name="name">非空名字。</param>
    /// <returns>形如「你好，世界」的问候。</returns>
    /// <exception cref="ArgumentException">名字为空或空白。</exception>
    public static string Greet(string name)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        return $"你好，{name}";
    }
}
