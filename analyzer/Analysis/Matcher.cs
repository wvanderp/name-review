namespace NamingReview.Analyzer.Analysis;

/// <summary>
/// Matches declarations of the target revision to declarations of the original (merge-base) revision.
///
/// Types are matched first (exact identity → same name elsewhere → probable renames, top-level
/// types before nested types), then members are matched inside matched type pairs
/// (exact signature → same name with changed signature → probable renames), and finally
/// members that moved between types are matched globally by name and body similarity.
/// </summary>
public sealed class Matcher
{
    private readonly DeclarationModel _base;
    private readonly DeclarationModel _target;
    private readonly FileLineage _lineage;

    /// <summary>Target type → original type.</summary>
    public Dictionary<TypeEntity, TypeEntity> TypeMap { get; } = new();

    /// <summary>Target member → original member.</summary>
    public Dictionary<MemberEntity, MemberEntity> MemberMap { get; } = new();

    private readonly HashSet<TypeEntity> _matchedBaseTypes = new();
    private readonly HashSet<MemberEntity> _matchedBaseMembers = new();

    private const double SameNameTypeThreshold = 0.25;
    private const double RenamedTypeThreshold = 0.5;
    private const double RenamedMethodThreshold = 0.5;
    private const double MovedMethodThreshold = 0.5;

    public Matcher(DeclarationModel baseModel, DeclarationModel targetModel, FileLineage lineage)
    {
        _base = baseModel;
        _target = targetModel;
        _lineage = lineage;
    }

    public void Run()
    {
        MatchTypes();
        foreach (var (target, original) in TypeMap.ToList())
        {
            MatchMembers(target, original);
        }
        MatchMovedMembers();
    }

    // ------------------------------------------------------------------ types

    private void MatchTypes()
    {
        // 1. Unchanged identity: same namespace, containing types, name and arity.
        foreach (var t in _target.Types)
        {
            if (_base.TypesByKey.TryGetValue(t.Key, out var b))
            {
                LinkType(t, b);
            }
        }

        var maxDepth = _target.Types.Count == 0 ? -1 : _target.Types.Max(t => t.Depth);
        for (var depth = 0; depth <= maxDepth; depth++)
        {
            // 2. Same name, different location (namespace change, renamed containing type, moved).
            var candidates = new List<(TypeEntity T, TypeEntity B, double Score)>();
            foreach (var t in UnmatchedTargetTypes(depth))
            {
                foreach (var b in _base.Types)
                {
                    if (_matchedBaseTypes.Contains(b) || b.Name != t.Name)
                    {
                        continue;
                    }
                    var score = TypeSimilarity(t, b);
                    if (ParentsCorrespond(t, b) || _lineage.Related(t, b) || score >= SameNameTypeThreshold)
                    {
                        // Prefer the same arity and kind when several same-named candidates exist.
                        var bonus = (t.Arity == b.Arity ? 0.05 : 0) + (t.KindCategory == b.KindCategory ? 0.05 : 0);
                        candidates.Add((t, b, score + bonus));
                    }
                }
            }
            Greedy(candidates, LinkType);

            // 3. Probable renames: same kind category and depth, structurally similar.
            candidates.Clear();
            foreach (var t in UnmatchedTargetTypes(depth))
            {
                foreach (var b in _base.Types)
                {
                    if (_matchedBaseTypes.Contains(b) || b.Depth != depth || b.KindCategory != t.KindCategory)
                    {
                        continue;
                    }
                    var score = TypeSimilarity(t, b);
                    if (score >= RenamedTypeThreshold)
                    {
                        candidates.Add((t, b, score));
                    }
                }
            }
            Greedy(candidates, LinkType);
        }
    }

    private IEnumerable<TypeEntity> UnmatchedTargetTypes(int depth) =>
        _target.Types.Where(t => t.Depth == depth && !TypeMap.ContainsKey(t)).ToList();

    private void LinkType(TypeEntity t, TypeEntity b)
    {
        if (TypeMap.ContainsKey(t) || _matchedBaseTypes.Contains(b))
        {
            return;
        }
        TypeMap[t] = b;
        _matchedBaseTypes.Add(b);
    }

    private bool ParentsCorrespond(TypeEntity t, TypeEntity b)
    {
        if (t.Parent is null || b.Parent is null)
        {
            return t.Parent is null && b.Parent is null && t.Namespace == b.Namespace;
        }
        return TypeMap.TryGetValue(t.Parent, out var mapped) && mapped == b.Parent;
    }

    private double TypeSimilarity(TypeEntity t, TypeEntity b)
    {
        double memberSimilarity = t.MemberShapes.Count == 0 && b.MemberShapes.Count == 0
            ? 0.5
            : Similarity.Jaccard(t.MemberShapes, b.MemberShapes);
        var textSimilarity = Similarity.Weighted(t.Tokens, b.Tokens);
        var related = _lineage.Related(t, b) ? 1.0 : 0.0;
        var sameContainer = ParentsCorrespond(t, b) ? 1.0 : 0.0;
        var samePosition = related > 0 && t.FileOrdinal == b.FileOrdinal ? 1.0 : 0.0;

        return 0.4 * memberSimilarity
             + 0.35 * textSimilarity
             + 0.1 * related
             + 0.1 * sameContainer
             + 0.05 * samePosition;
    }

    // ---------------------------------------------------------------- members

    private void MatchMembers(TypeEntity target, TypeEntity original)
    {
        // 1. Unchanged signature.
        foreach (var m in target.Members)
        {
            if (original.MembersByKey.TryGetValue(m.LocalKey, out var b) && !_matchedBaseMembers.Contains(b))
            {
                LinkMember(m, b);
            }
        }

        // 2. Same name (parameters, generic arity or return type changed). Distinct overloads are
        //    paired by similarity; surplus overloads remain unmatched (genuinely new overloads).
        var candidates = new List<(MemberEntity T, MemberEntity B, double Score)>();
        foreach (var m in target.Members.Where(m => !MemberMap.ContainsKey(m)))
        {
            foreach (var b in original.Members.Where(b => !_matchedBaseMembers.Contains(b) && b.Kind == m.Kind && b.Name == m.Name))
            {
                candidates.Add((m, b, MemberSimilarity(m, b, target, original)));
            }
        }
        Greedy(candidates, LinkMember);

        // 3. Probable renames (only informational: a renamed member is reviewed just like a new one,
        //    but it lets the card show the previous name).
        candidates.Clear();
        foreach (var m in target.Members.Where(m => !MemberMap.ContainsKey(m)))
        {
            foreach (var b in original.Members.Where(b => !_matchedBaseMembers.Contains(b) && b.Kind == m.Kind))
            {
                var score = MemberSimilarity(m, b, target, original);
                if (score >= RenamedMethodThreshold)
                {
                    candidates.Add((m, b, score));
                }
            }
        }
        Greedy(candidates, LinkMember);
    }

    /// <summary>Methods moved between types keep their name; match them across the whole model.</summary>
    private void MatchMovedMembers()
    {
        var unmatchedBase = _base.Members
            .Where(b => !_matchedBaseMembers.Contains(b) && b.Kind == DeclKind.Method)
            .GroupBy(b => b.Name)
            .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.Ordinal);

        var candidates = new List<(MemberEntity T, MemberEntity B, double Score)>();
        foreach (var m in _target.Members.Where(m => !MemberMap.ContainsKey(m) && m.Kind == DeclKind.Method))
        {
            if (!unmatchedBase.TryGetValue(m.Name, out var list))
            {
                continue;
            }
            foreach (var b in list)
            {
                var body = Similarity.Weighted(m.Tokens, b.Tokens);
                var sameSignature = m.ParamSig == b.ParamSig && m.ReturnTypeText == b.ReturnTypeText;
                if (body >= MovedMethodThreshold || (sameSignature && body >= 0.3))
                {
                    candidates.Add((m, b, body + (sameSignature ? 0.2 : 0)));
                }
            }
        }
        Greedy(candidates, LinkMember);
    }

    private void LinkMember(MemberEntity t, MemberEntity b)
    {
        if (MemberMap.ContainsKey(t) || _matchedBaseMembers.Contains(b))
        {
            return;
        }
        MemberMap[t] = b;
        _matchedBaseMembers.Add(b);
    }

    private double MemberSimilarity(MemberEntity t, MemberEntity b, TypeEntity tOwner, TypeEntity bOwner)
    {
        var position = 1.0 - Math.Abs(
            (double)t.Ordinal / Math.Max(1, tOwner.Members.Count) -
            (double)b.Ordinal / Math.Max(1, bOwner.Members.Count));

        if (t.Kind == DeclKind.EnumMember)
        {
            var sameValue = t.EnumValueText is not null && t.EnumValueText == b.EnumValueText ? 1.0 : 0.0;
            var sameOrdinal = t.Ordinal == b.Ordinal ? 1.0 : 0.0;
            var sameCount = tOwner.Members.Count == bOwner.Members.Count ? 1.0 : 0.0;
            return 0.4 * sameOrdinal + 0.3 * sameValue + 0.2 * position + 0.1 * sameCount;
        }

        var body = Similarity.Weighted(t.Tokens, b.Tokens);
        var sameParams = t.ParamSig == b.ParamSig ? 1.0 : 0.0;
        var sameReturn = t.ReturnTypeText == b.ReturnTypeText ? 1.0 : 0.0;
        var sameArity = t.Arity == b.Arity ? 1.0 : 0.0;
        var samePrefix = t.Prefix == b.Prefix ? 1.0 : 0.0;
        return 0.5 * body + 0.15 * sameParams + 0.1 * sameReturn + 0.05 * sameArity + 0.05 * samePrefix + 0.15 * position;
    }

    // ---------------------------------------------------------------- helpers

    private static void Greedy<T>(List<(T Target, T Base, double Score)> candidates, Action<T, T> link)
    {
        foreach (var (t, b, _) in candidates.OrderByDescending(c => c.Score))
        {
            link(t, b);
        }
    }
}

/// <summary>Maps original file paths to target file paths using git rename information.</summary>
public sealed class FileLineage
{
    private readonly Dictionary<string, string?> _baseToTarget = new(StringComparer.Ordinal);

    public FileLineage(IEnumerable<Models.FileChange> changes)
    {
        foreach (var change in changes)
        {
            switch (change.Status)
            {
                case "R" when change.OldPath is not null:
                    _baseToTarget[change.OldPath] = change.Path;
                    break;
                case "D":
                    _baseToTarget[change.Path] = null;
                    break;
            }
        }
    }

    public string? MapToTarget(string basePath) =>
        _baseToTarget.TryGetValue(basePath, out var mapped) ? mapped : basePath;

    /// <summary>True when one of the original declaration's files continues as one of the target declaration's files.</summary>
    public bool Related(Entity target, Entity original)
    {
        var targetFiles = target.FilePaths.ToHashSet(StringComparer.Ordinal);
        return original.FilePaths.Any(p => MapToTarget(p) is { } mapped && targetFiles.Contains(mapped));
    }
}

public static class Similarity
{
    public static double Jaccard(HashSet<string> a, HashSet<string> b)
    {
        if (a.Count == 0 && b.Count == 0)
        {
            return 1.0;
        }
        var intersection = a.Count(b.Contains);
        return (double)intersection / (a.Count + b.Count - intersection);
    }

    /// <summary>Weighted (multiset) Jaccard similarity of two token bags.</summary>
    public static double Weighted(Dictionary<string, int> a, Dictionary<string, int> b)
    {
        if (a.Count == 0 && b.Count == 0)
        {
            return 1.0;
        }
        long min = 0, max = 0;
        foreach (var (token, countA) in a)
        {
            b.TryGetValue(token, out var countB);
            min += Math.Min(countA, countB);
            max += Math.Max(countA, countB);
        }
        foreach (var (token, countB) in b)
        {
            if (!a.ContainsKey(token))
            {
                max += countB;
            }
        }
        return max == 0 ? 1.0 : (double)min / max;
    }
}
