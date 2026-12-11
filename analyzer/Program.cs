using System.Text.Json;
using System.Text.Json.Serialization;
using NamingReview.Analyzer.Analysis;
using NamingReview.Analyzer.Models;

// Usage: NamingReview.Analyzer --input <path-to-input.json>
// Machine-readable JSON is written to stdout; diagnostics and progress go to stderr.
// Progress lines have the form "@@progress <message>".

var jsonOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web)
{
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    WriteIndented = false,
};

var inputIndex = Array.IndexOf(args, "--input");
if (inputIndex < 0 || inputIndex + 1 >= args.Length)
{
    Console.Error.WriteLine("Usage: NamingReview.Analyzer --input <input.json>");
    return 64;
}

var log = new Log();
try
{
    var input = JsonSerializer.Deserialize<AnalyzerInput>(await File.ReadAllTextAsync(args[inputIndex + 1]), jsonOptions)
        ?? throw new AnalysisException("Analyzer input is empty.");

    var output = await new ReviewAnalyzer(input, log).RunAsync();
    Console.Out.Write(JsonSerializer.Serialize(output, jsonOptions));
    Console.Out.Flush();
    return 0;
}
catch (AnalysisException ex)
{
    Console.Out.Write(JsonSerializer.Serialize(new AnalyzerError { Error = ex.Message, Warnings = log.Warnings }, jsonOptions));
    return 2;
}
catch (Exception ex)
{
    Console.Error.WriteLine(ex.ToString());
    Console.Out.Write(JsonSerializer.Serialize(new AnalyzerError { Error = $"Unexpected analyzer failure: {ex.Message}", Warnings = log.Warnings }, jsonOptions));
    return 1;
}
