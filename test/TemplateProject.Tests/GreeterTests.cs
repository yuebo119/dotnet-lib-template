using TUnit.Assertions;
using TUnit.Core;

namespace TemplateProject.Tests;

public class GreeterTests
{
    [Test]
    public async Task 问候返回带名字的文本()
    {
        var result = Greeter.Greet("世界");

        await Assert.That(result).IsEqualTo("你好，世界");
    }

    [Test]
    public async Task 空白名字抛参数异常()
    {
        await Assert.That(() => Greeter.Greet(" ")).Throws<ArgumentException>();
    }
}
