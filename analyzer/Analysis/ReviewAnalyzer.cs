using NamingReview.Analyzer.Models;

namespace NamingReview.Analyzer.Analysis;

public sealed class ReviewAnalyzer(AnalyzerInput input, Log log)
{
    public async Task<AnalyzerOutput> RunAsync()
    {
        if (string.IsNullOrWhiteSpace(input.ProjectPath))
        {
            throw new AnalysisException("No project or solution path was supplied.");
        }
        if (!Directory.Exists(input.TargetDir))
        {
            throw new AnalysisException($"Target snapshot directory '{input.TargetDir}' does not exist.");
        }

        // Both revisions are loaded concurrently; each uses its own MSBuild workspace.
        var baseTask = Directory.Exists(input.BaseDir)
            ? SnapshotLoader.LoadAsync(input.BaseDir, input.ProjectPath, input.Restore, "original", required: false, log)
            : Task.FromResult(new Snapshot { Root = input.BaseDir });
        var targetTask = SnapshotLoader.LoadAsync(input.TargetDir, input.ProjectPath, input.Restore, "target", required: true, log);
        var snapshots = await Task.WhenAll(baseTask, targetTask);
        var (baseSnapshot, targetSnapshot) = (snapshots[0], snapshots[1]);

        if (targetSnapshot.Files.Count == 0)
        {
            throw new AnalysisException($"No C# source files were found for '{input.ProjectPath}' in the target revision. The project could not be analysed.");
        }

        log.Progress("Analysing symbols");
        var baseModel = DeclarationExtractor.Extract(baseSnapshot.Files);
        var targetModel = DeclarationExtractor.Extract(targetSnapshot.Files);

        var matcher = new Matcher(baseModel, targetModel, new FileLineage(input.Changes));
        matcher.Run();

        var changedFiles = ChangedFiles(input.Changes);
        var renamedFrom = input.Changes
            .Where(c => c.Status == "R" && c.OldPath is not null)
            .ToDictionary(c => c.Path, c => c.OldPath!, StringComparer.Ordinal);

        var builder = new SymbolBuilder(renamedFrom);
        var symbols = new List<ReviewSymbol>();

        foreach (var type in targetModel.Types)
        {
            matcher.TypeMap.TryGetValue(type, out var original);
            if (IsReviewable(type, original, changedFiles))
            {
                symbols.Add(builder.BuildType(type, original, changedFiles));
            }
        }
        foreach (var member in targetModel.Members)
        {
            matcher.MemberMap.TryGetValue(member, out var original);
            if (IsReviewable(member, original, changedFiles))
            {
                symbols.Add(builder.BuildMember(member, original, changedFiles));
            }
        }

        symbols = symbols
            .GroupBy(s => s.Id)
            .Select(g => g.First())
            .OrderBy(s => s.FilePath, StringComparer.Ordinal)
            .ThenBy(s => s.LineNumber)
            .ToList();

        return new AnalyzerOutput
        {
            Symbols = symbols,
            Warnings = log.Warnings,
            Stats = new AnalyzerStats
            {
                BaseFiles = baseSnapshot.DistinctFileCount,
                TargetFiles = targetSnapshot.DistinctFileCount,
                ChangedFiles = changedFiles.Count,
                BaseDeclarations = baseModel.DeclarationCount,
                TargetDeclarations = targetModel.DeclarationCount,
                SemanticAnalysis = targetSnapshot.Semantic && (baseSnapshot.Semantic || !baseSnapshot.ProjectFileExists),
                Projects = targetSnapshot.Projects,
            },
        };
    }

    /// <summary>
    /// A target declaration is reviewed when it has no counterpart (new) or its identifier differs
    /// from its counterpart (renamed) — and only when at least one of its declarations lives in a
    /// file whose contents changed. Declarations in untouched files cannot have new names.
    /// </summary>
    private static bool IsReviewable(Entity entity, Entity? original, HashSet<string> changedFiles)
    {
        if (original is not null && original.Name == entity.Name)
        {
            return false;
        }
        return entity.FilePaths.Any(changedFiles.Contains);
    }

    private static HashSet<string> ChangedFiles(IEnumerable<FileChange> changes)
    {
        var result = new HashSet<string>(StringComparer.Ordinal);
        foreach (var change in changes)
        {
            switch (change.Status)
            {
                case "A" or "M" or "T" or "C":
                    result.Add(change.Path);
                    break;
                case "R" when change.Similarity is null or < 100:
                    result.Add(change.Path);
                    break;
            }
        }
        return result;
    }
}
