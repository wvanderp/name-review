using System.Diagnostics;
using System.Xml.Linq;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.MSBuild;
using NamingReview.Analyzer.Models;

namespace NamingReview.Analyzer.Analysis;

/// <summary>A C# source file belonging to the analysed scope of one revision.</summary>
public sealed class SourceFile
{
    public required string RelPath { get; init; }
    public required SyntaxTree Tree { get; init; }
    public Compilation? Compilation { get; init; }

    private SemanticModel? _model;
    private bool _modelFailed;

    public SemanticModel? Model
    {
        get
        {
            if (_model is null && !_modelFailed && Compilation is not null)
            {
                try { _model = Compilation.GetSemanticModel(Tree); }
                catch { _modelFailed = true; }
            }
            return _model;
        }
    }
}

/// <summary>All C# sources of the selected solution/project in one revision.</summary>
public sealed class Snapshot
{
    public required string Root { get; init; }
    public List<SourceFile> Files { get; } = new();
    public List<string> Projects { get; } = new();
    public bool ProjectFileExists { get; set; }
    public bool Semantic { get; set; }

    public int DistinctFileCount => Files.Select(f => f.RelPath).Distinct(StringComparer.Ordinal).Count();
}

public static class SnapshotLoader
{
    private static readonly CSharpParseOptions FallbackParseOptions =
        new(LanguageVersion.Preview, DocumentationMode.Parse);

    public static async Task<Snapshot> LoadAsync(string root, string projectRelPath, bool restore, string label, bool required, Log log)
    {
        var snapshot = new Snapshot { Root = Path.GetFullPath(root) };
        var projectFile = Path.GetFullPath(Path.Combine(snapshot.Root, projectRelPath.Replace('/', Path.DirectorySeparatorChar)));

        if (!File.Exists(projectFile))
        {
            if (required)
            {
                throw new AnalysisException($"The selected file '{projectRelPath}' does not exist in the {label} revision.");
            }

            // The project did not exist yet in the original revision: everything is new.
            return snapshot;
        }

        snapshot.ProjectFileExists = true;

        if (restore)
        {
            log.Progress($"Restoring packages ({label})");
            await RestoreAsync(projectFile, label, log);
        }

        log.Progress($"Loading C# projects ({label})");
        try
        {
            await LoadWithMsBuildAsync(snapshot, projectFile, label, log);
        }
        catch (Exception ex)
        {
            log.Debug($"MSBuildWorkspace failed for {label}: {ex}");
            log.Warn($"Could not load the {label} revision with MSBuild ({ex.GetType().Name}: {FirstLine(ex.Message)}). Falling back to syntax-only analysis; results may be incomplete.");
            snapshot.Files.Clear();
            snapshot.Projects.Clear();
        }

        if (snapshot.Files.Count == 0)
        {
            if (snapshot.Projects.Count > 0)
            {
                log.Warn($"MSBuild returned no C# documents for the {label} revision. Falling back to syntax-only analysis; results may be incomplete.");
            }
            LoadWithSyntaxFallback(snapshot, projectFile, log);
        }

        return snapshot;
    }

    private static async Task RestoreAsync(string projectFile, string label, Log log)
    {
        try
        {
            var psi = new ProcessStartInfo(DotnetHost(), ["restore", projectFile, "-v", "q", "-nologo"])
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                WorkingDirectory = Path.GetDirectoryName(projectFile)!,
            };
            using var process = Process.Start(psi) ?? throw new InvalidOperationException("Could not start dotnet restore.");
            var stdout = process.StandardOutput.ReadToEndAsync();
            var stderr = process.StandardError.ReadToEndAsync();
            using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(4));
            try
            {
                await process.WaitForExitAsync(cts.Token);
            }
            catch (OperationCanceledException)
            {
                try { process.Kill(entireProcessTree: true); } catch { /* ignore */ }
                log.Warn($"Package restore for the {label} revision timed out. Semantic details may be incomplete.");
                return;
            }

            if (process.ExitCode != 0)
            {
                var output = (await stdout + "\n" + await stderr).Trim();
                log.Debug(output);
                var firstError = output.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.Contains("error", StringComparison.OrdinalIgnoreCase));
                log.Warn($"Package restore failed for the {label} revision{(firstError is null ? "" : $": {Truncate(firstError, 300)}")}. Semantic details may be incomplete.");
            }
        }
        catch (Exception ex)
        {
            log.Warn($"Package restore could not run for the {label} revision ({ex.Message}). Semantic details may be incomplete.");
        }
    }

    private static async Task LoadWithMsBuildAsync(Snapshot snapshot, string projectFile, string label, Log log)
    {
        using var workspace = MSBuildWorkspace.Create(new Dictionary<string, string>
        {
            // Keep design-time builds cheap and quiet.
            ["RunAnalyzers"] = "false",
            ["RunAnalyzersDuringBuild"] = "false",
            ["TreatWarningsAsErrors"] = "false",
        });

        var failures = new List<string>();
        using var _ = workspace.RegisterWorkspaceFailedHandler(e =>
        {
            if (e.Diagnostic.Kind == WorkspaceDiagnosticKind.Failure)
            {
                failures.Add(e.Diagnostic.Message);
            }
        });

        IEnumerable<Project> projects;
        var extension = Path.GetExtension(projectFile).ToLowerInvariant();
        if (extension is ".sln" or ".slnx")
        {
            var solution = await workspace.OpenSolutionAsync(projectFile);
            projects = solution.Projects;
        }
        else
        {
            var project = await workspace.OpenProjectAsync(projectFile);
            // Only the selected project is in scope; referenced projects are loaded for semantics only.
            projects = [project];
        }

        var csharpProjects = projects.Where(p => p.Language == LanguageNames.CSharp).ToList();
        var semanticOk = csharpProjects.Count > 0;

        foreach (var project in csharpProjects)
        {
            var projectName = project.Name;
            if (!snapshot.Projects.Contains(projectName))
            {
                snapshot.Projects.Add(projectName);
            }

            Compilation? compilation = null;
            try
            {
                compilation = await project.GetCompilationAsync();
            }
            catch (Exception ex)
            {
                log.Debug($"Compilation failed for {projectName}: {ex.Message}");
            }

            if (compilation is null || compilation.GetSpecialType(SpecialType.System_Object).TypeKind == TypeKind.Error)
            {
                semanticOk = false;
            }

            foreach (var document in project.Documents)
            {
                if (document.FilePath is null)
                {
                    continue;
                }

                var relPath = ToRelative(snapshot.Root, document.FilePath);
                if (relPath is null || IsExcludedPath(relPath))
                {
                    continue;
                }

                var tree = await document.GetSyntaxTreeAsync();
                if (tree is null || IsGeneratedTree(tree))
                {
                    continue;
                }

                snapshot.Files.Add(new SourceFile { RelPath = relPath, Tree = tree, Compilation = compilation });
            }
        }

        var distinctFailures = failures.Distinct().ToList();
        foreach (var failure in distinctFailures.Take(3))
        {
            log.Warn($"MSBuild reported a problem while loading the {label} revision: {Truncate(FirstLine(failure), 300)}");
        }
        if (distinctFailures.Count > 3)
        {
            log.Warn($"MSBuild reported {distinctFailures.Count - 3} more problems while loading the {label} revision.");
        }
        if (!semanticOk && csharpProjects.Count > 0)
        {
            log.Warn($"Semantic information for the {label} revision is incomplete (missing references or failed design-time build). Symbol detection uses syntax; details may be incomplete.");
        }

        snapshot.Semantic = semanticOk;
    }

    /// <summary>
    /// Syntax-only fallback: discovers projects from the solution/project file and parses
    /// all C# files below each project directory (SDK-style default globbing).
    /// </summary>
    private static void LoadWithSyntaxFallback(Snapshot snapshot, string projectFile, Log log)
    {
        var projectFiles = DiscoverProjectFiles(projectFile).Where(File.Exists).Distinct().ToList();
        if (projectFiles.Count == 0)
        {
            return;
        }

        var seen = new HashSet<string>(StringComparer.Ordinal);
        var trees = new List<(string RelPath, SyntaxTree Tree)>();
        foreach (var csproj in projectFiles)
        {
            snapshot.Projects.Add(Path.GetFileNameWithoutExtension(csproj));
            var dir = Path.GetDirectoryName(csproj)!;
            foreach (var file in Directory.EnumerateFiles(dir, "*.cs", SearchOption.AllDirectories))
            {
                var relPath = ToRelative(snapshot.Root, file);
                if (relPath is null || IsExcludedPath(relPath) || !seen.Add(relPath))
                {
                    continue;
                }

                var tree = CSharpSyntaxTree.ParseText(File.ReadAllText(file), FallbackParseOptions, path: file);
                if (!IsGeneratedTree(tree))
                {
                    trees.Add((relPath, tree));
                }
            }
        }

        // A best-effort compilation against the runtime's own assemblies gives declared-symbol information.
        var references = ((AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES") as string) ?? "")
            .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Where(p => Path.GetFileName(p).StartsWith("System", StringComparison.Ordinal) || Path.GetFileName(p) is "mscorlib.dll" or "netstandard.dll")
            .Select(p => MetadataReference.CreateFromFile(p))
            .ToList();
        var compilation = CSharpCompilation.Create(
            "NamingReviewFallback",
            trees.Select(t => t.Tree),
            references,
            new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary));

        foreach (var (relPath, tree) in trees)
        {
            snapshot.Files.Add(new SourceFile { RelPath = relPath, Tree = tree, Compilation = compilation });
        }

        snapshot.Semantic = false;
        log.Debug($"Syntax fallback loaded {trees.Count} files from {projectFiles.Count} project(s).");
    }

    private static IEnumerable<string> DiscoverProjectFiles(string projectFile)
    {
        var dir = Path.GetDirectoryName(projectFile)!;
        switch (Path.GetExtension(projectFile).ToLowerInvariant())
        {
            case ".csproj":
                yield return projectFile;
                break;
            case ".slnx":
            {
                XDocument doc;
                try { doc = XDocument.Load(projectFile); }
                catch { yield break; }
                foreach (var element in doc.Descendants().Where(e => e.Name.LocalName == "Project"))
                {
                    var path = element.Attribute("Path")?.Value;
                    if (path is not null && path.EndsWith(".csproj", StringComparison.OrdinalIgnoreCase))
                    {
                        yield return Path.GetFullPath(Path.Combine(dir, path.Replace('\\', Path.DirectorySeparatorChar)));
                    }
                }
                break;
            }
            case ".sln":
                // Project("{GUID}") = "Name", "relative\path.csproj", "{GUID}"
                foreach (var line in File.ReadLines(projectFile))
                {
                    if (!line.StartsWith("Project(", StringComparison.Ordinal))
                    {
                        continue;
                    }
                    var parts = line.Split('"');
                    var path = parts.FirstOrDefault(p => p.EndsWith(".csproj", StringComparison.OrdinalIgnoreCase));
                    if (path is not null)
                    {
                        yield return Path.GetFullPath(Path.Combine(dir, path.Replace('\\', Path.DirectorySeparatorChar)));
                    }
                }
                break;
        }
    }

    private static string? ToRelative(string root, string fullPath)
    {
        var relative = Path.GetRelativePath(root, Path.GetFullPath(fullPath));
        if (relative.StartsWith("..", StringComparison.Ordinal) || Path.IsPathRooted(relative))
        {
            return null; // outside the repository snapshot
        }
        return relative.Replace('\\', '/');
    }

    private static bool IsExcludedPath(string relPath)
    {
        var segments = relPath.Split('/');
        if (segments.Take(segments.Length - 1).Any(s => s.Equals("obj", StringComparison.OrdinalIgnoreCase) || s.Equals("bin", StringComparison.OrdinalIgnoreCase)))
        {
            return true;
        }
        var fileName = segments[^1];
        return fileName.EndsWith(".g.cs", StringComparison.OrdinalIgnoreCase)
            || fileName.EndsWith(".g.i.cs", StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsGeneratedTree(SyntaxTree tree)
    {
        var root = tree.GetRoot();
        foreach (var trivia in root.GetLeadingTrivia().Take(20))
        {
            if ((trivia.IsKind(SyntaxKind.SingleLineCommentTrivia) || trivia.IsKind(SyntaxKind.MultiLineCommentTrivia))
                && trivia.ToString().Contains("<auto-generated", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    public static string DotnetHost()
    {
        var hostPath = Environment.GetEnvironmentVariable("DOTNET_HOST_PATH");
        if (!string.IsNullOrEmpty(hostPath) && File.Exists(hostPath))
        {
            return hostPath;
        }
        var processPath = Environment.ProcessPath;
        if (processPath is not null && Path.GetFileNameWithoutExtension(processPath).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
        {
            return processPath;
        }
        return "dotnet";
    }

    private static string FirstLine(string text) => text.Split('\n')[0].Trim();

    private static string Truncate(string text, int max) => text.Length <= max ? text : text[..max] + "…";
}
