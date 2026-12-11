namespace NamingReview.Analyzer.Analysis;

/// <summary>Collects user-facing warnings and reports progress on stderr.</summary>
public sealed class Log
{
    private readonly object _gate = new();

    public List<string> Warnings { get; } = new();

    public void Progress(string message)
    {
        lock (_gate)
        {
            Console.Error.WriteLine($"@@progress {message}");
            Console.Error.Flush();
        }
    }

    public void Warn(string message)
    {
        lock (_gate)
        {
            if (!Warnings.Contains(message))
            {
                Warnings.Add(message);
            }
            Console.Error.WriteLine($"warning: {message}");
        }
    }

    public void Debug(string message)
    {
        lock (_gate)
        {
            Console.Error.WriteLine(message);
        }
    }
}
