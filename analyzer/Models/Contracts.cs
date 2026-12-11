namespace NamingReview.Analyzer.Models;

/// <summary>Input supplied by the Next.js backend (as a JSON file).</summary>
public sealed class AnalyzerInput
{
    /// <summary>Directory containing the materialised merge-base snapshot.</summary>
    public string BaseDir { get; set; } = "";

    /// <summary>Directory containing the materialised target snapshot.</summary>
    public string TargetDir { get; set; } = "";

    /// <summary>Repository-relative path of the selected .sln, .slnx or .csproj file.</summary>
    public string ProjectPath { get; set; } = "";

    /// <summary>Changed files between the merge base and the target (git diff --name-status -M).</summary>
    public List<FileChange> Changes { get; set; } = new();

    /// <summary>Run "dotnet restore" on both snapshots before loading them.</summary>
    public bool Restore { get; set; } = true;
}

public sealed class FileChange
{
    /// <summary>Single letter git status: A, M, D, R, C, T.</summary>
    public string Status { get; set; } = "";

    /// <summary>Repository-relative path in the target revision (or the deleted path for D).</summary>
    public string Path { get; set; } = "";

    /// <summary>Repository-relative path in the original revision for renames and copies.</summary>
    public string? OldPath { get; set; }

    /// <summary>Git similarity index for renames and copies (0-100).</summary>
    public int? Similarity { get; set; }
}

public sealed class ReviewSymbol
{
    public string Id { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Name { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string QualifiedName { get; set; } = "";

    public string Namespace { get; set; } = "";
    public string? ContainingType { get; set; }
    public string? Accessibility { get; set; }
    public string? ExplicitInterface { get; set; }

    public string ChangeKind { get; set; } = "";
    public string? PreviousName { get; set; }
    public string? PreviousQualifiedName { get; set; }

    public string FilePath { get; set; } = "";
    public string? PreviousFilePath { get; set; }
    public int LineNumber { get; set; }
    public int StartLine { get; set; }
    public int EndLine { get; set; }
    public List<string>? OtherFilePaths { get; set; }

    public string? Signature { get; set; }
    public string? SourceCode { get; set; }
    public string? Documentation { get; set; }

    public string? ReturnType { get; set; }
    public List<string>? Parameters { get; set; }
    public List<string>? GenericParameters { get; set; }
    public List<string>? Attributes { get; set; }
    public List<string>? Modifiers { get; set; }
    public List<string>? Interfaces { get; set; }
    public string? BaseType { get; set; }
    public List<string>? SiblingMembers { get; set; }
    public List<string>? Members { get; set; }
}

public sealed class AnalyzerStats
{
    public int BaseFiles { get; set; }
    public int TargetFiles { get; set; }
    public int ChangedFiles { get; set; }
    public int BaseDeclarations { get; set; }
    public int TargetDeclarations { get; set; }
    public bool SemanticAnalysis { get; set; }
    public List<string> Projects { get; set; } = new();
}

public sealed class AnalyzerOutput
{
    public List<ReviewSymbol> Symbols { get; set; } = new();
    public List<string> Warnings { get; set; } = new();
    public AnalyzerStats Stats { get; set; } = new();
}

public sealed class AnalyzerError
{
    public string Error { get; set; } = "";
    public List<string> Warnings { get; set; } = new();
}

/// <summary>An expected, user-facing analysis failure.</summary>
public sealed class AnalysisException(string message) : Exception(message);
