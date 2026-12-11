using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace NamingReview.Analyzer.Analysis;

public enum DeclKind
{
    Class,
    Record,
    RecordStruct,
    Struct,
    Interface,
    Enum,
    EnumMember,
    Method,
}

/// <summary>One syntactic declaration of a logical entity (partial declarations have several).</summary>
public sealed class DeclPart
{
    public required SourceFile File { get; init; }
    public required SyntaxNode Node { get; init; }
    public required SyntaxToken Identifier { get; init; }
}

public abstract class Entity
{
    public required string Name { get; init; }
    public int Arity { get; init; }
    public DeclKind Kind { get; init; }
    public List<DeclPart> Parts { get; } = new();

    private Dictionary<string, int>? _tokens;

    /// <summary>Multiset of the declaration's tokens, excluding its own name (used for similarity).</summary>
    public Dictionary<string, int> Tokens => _tokens ??= BuildTokens();

    protected virtual bool IncludeToken(SyntaxToken token, DeclPart part) => token != part.Identifier;

    private Dictionary<string, int> BuildTokens()
    {
        var bag = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var part in Parts)
        {
            foreach (var token in part.Node.DescendantTokens())
            {
                if (!IncludeToken(token, part))
                {
                    continue;
                }
                var text = token.ValueText;
                bag[text] = bag.TryGetValue(text, out var n) ? n + 1 : 1;
            }
        }
        return bag;
    }

    public bool AddPart(DeclPart part)
    {
        foreach (var existing in Parts)
        {
            if (existing.File.RelPath == part.File.RelPath && existing.Identifier.SpanStart == part.Identifier.SpanStart)
            {
                return false; // same declaration seen through another project / target framework
            }
        }
        Parts.Add(part);
        return true;
    }

    public IEnumerable<string> FilePaths => Parts.Select(p => p.File.RelPath).Distinct(StringComparer.Ordinal);
}

public sealed class TypeEntity : Entity
{
    public required string Key { get; init; }
    public required string Namespace { get; init; }
    public TypeEntity? Parent { get; init; }
    public int Depth { get; init; }

    public List<MemberEntity> Members { get; } = new();
    public Dictionary<string, MemberEntity> MembersByKey { get; } = new(StringComparer.Ordinal);

    /// <summary>Kind+name of every member (including excluded members such as properties) for similarity.</summary>
    public HashSet<string> MemberShapes { get; } = new(StringComparer.Ordinal);

    /// <summary>Ordinal among the types of its first file (for positional similarity).</summary>
    public int FileOrdinal { get; set; }

    protected override bool IncludeToken(SyntaxToken token, DeclPart part) =>
        token != part.Identifier && token.ValueText != Name;

    public string KindCategory => Kind switch
    {
        DeclKind.Class or DeclKind.Record => "class",
        DeclKind.Struct or DeclKind.RecordStruct => "struct",
        DeclKind.Interface => "interface",
        DeclKind.Enum => "enum",
        _ => "other",
    };
}

public sealed class MemberEntity : Entity
{
    public required TypeEntity Owner { get; init; }
    public required string LocalKey { get; init; }

    /// <summary>Normalised parameter types, e.g. "string,ref int".</summary>
    public string ParamSig { get; init; } = "";

    /// <summary>Explicit interface ("IFoo") or C# 14 extension block ("extension(string)") prefix.</summary>
    public string? Prefix { get; init; }
    public string? ExplicitInterface { get; init; }

    public int Ordinal { get; init; }
    public string? ReturnTypeText { get; init; }
    public string? EnumValueText { get; init; }
}

public sealed class DeclarationModel
{
    public List<TypeEntity> Types { get; } = new();
    public Dictionary<string, TypeEntity> TypesByKey { get; } = new(StringComparer.Ordinal);
    public List<MemberEntity> Members { get; } = new();

    public int DeclarationCount => Types.Count + Members.Count;
}

/// <summary>
/// Extracts the reviewable declarations (types, enum members, methods) from syntax trees.
/// Identity keys are syntax-based so they are stable regardless of whether semantic
/// information could be computed for a revision.
/// </summary>
public static class DeclarationExtractor
{
    public static DeclarationModel Extract(IEnumerable<SourceFile> files)
    {
        var model = new DeclarationModel();
        // Process files in a stable order so ordinals and primary parts are deterministic.
        foreach (var file in files.OrderBy(f => f.RelPath, StringComparer.Ordinal))
        {
            var root = (CompilationUnitSyntax)file.Tree.GetRoot();
            var fileTypeOrdinal = 0;
            VisitMembers(model, file, root.Members, "", null, null, ref fileTypeOrdinal);
        }
        return model;
    }

    private static void VisitMembers(
        DeclarationModel model,
        SourceFile file,
        SyntaxList<MemberDeclarationSyntax> members,
        string ns,
        TypeEntity? owner,
        string? extensionPrefix,
        ref int fileTypeOrdinal)
    {
        foreach (var member in members)
        {
            switch (member)
            {
                case BaseNamespaceDeclarationSyntax nsDecl:
                    VisitMembers(model, file, nsDecl.Members, CombineNamespace(ns, Normalize(nsDecl.Name.ToString())), null, null, ref fileTypeOrdinal);
                    break;

                case TypeDeclarationSyntax ext when ext.IsKind(SyntaxKind.ExtensionBlockDeclaration):
                    if (owner is not null)
                    {
                        var prefix = "extension" + Normalize(ext.ParameterList?.ToString() ?? "()");
                        VisitMembers(model, file, ext.Members, ns, owner, prefix, ref fileTypeOrdinal);
                    }
                    break;

                case BaseTypeDeclarationSyntax typeDecl:
                {
                    var type = AddType(model, file, typeDecl, ns, owner, fileTypeOrdinal++);
                    owner?.MemberShapes.Add("T:" + typeDecl.Identifier.ValueText);
                    if (typeDecl is TypeDeclarationSyntax withMembers)
                    {
                        VisitMembers(model, file, withMembers.Members, ns, type, null, ref fileTypeOrdinal);
                    }
                    else if (typeDecl is EnumDeclarationSyntax enumDecl)
                    {
                        foreach (var enumMember in enumDecl.Members)
                        {
                            AddEnumMember(model, file, enumMember, type);
                        }
                    }
                    break;
                }

                case MethodDeclarationSyntax method when owner is not null:
                    AddMethod(model, file, method, owner, extensionPrefix);
                    break;

                default:
                    if (owner is not null)
                    {
                        foreach (var shape in Shapes(member))
                        {
                            owner.MemberShapes.Add(shape);
                        }
                    }
                    break;
            }
        }
    }

    private static TypeEntity AddType(DeclarationModel model, SourceFile file, BaseTypeDeclarationSyntax decl, string ns, TypeEntity? parent, int fileOrdinal)
    {
        var name = decl.Identifier.ValueText;
        var arity = (decl as TypeDeclarationSyntax)?.TypeParameterList?.Parameters.Count ?? 0;
        var localKey = $"{name}`{arity}";
        var key = parent is null ? $"{ns}::{localKey}" : $"{parent.Key}/{localKey}";

        if (!model.TypesByKey.TryGetValue(key, out var entity))
        {
            entity = new TypeEntity
            {
                Key = key,
                Name = name,
                Arity = arity,
                Kind = TypeKind(decl),
                Namespace = ns,
                Parent = parent,
                Depth = parent is null ? 0 : parent.Depth + 1,
                FileOrdinal = fileOrdinal,
            };
            model.TypesByKey[key] = entity;
            model.Types.Add(entity);
        }

        entity.AddPart(new DeclPart { File = file, Node = decl, Identifier = decl.Identifier });
        return entity;
    }

    private static void AddMethod(DeclarationModel model, SourceFile file, MethodDeclarationSyntax decl, TypeEntity owner, string? extensionPrefix)
    {
        var name = decl.Identifier.ValueText;
        var arity = decl.TypeParameterList?.Parameters.Count ?? 0;
        var paramSig = ParameterSignature(decl.ParameterList);
        var explicitInterface = decl.ExplicitInterfaceSpecifier is null ? null : Normalize(decl.ExplicitInterfaceSpecifier.Name.ToString());
        var prefix = extensionPrefix ?? explicitInterface;
        var localKey = $"M:{prefix}.{name}`{arity}({paramSig})";

        owner.MemberShapes.Add("M:" + name);

        if (!owner.MembersByKey.TryGetValue(localKey, out var entity))
        {
            entity = new MemberEntity
            {
                Owner = owner,
                LocalKey = localKey,
                Name = name,
                Arity = arity,
                Kind = DeclKind.Method,
                ParamSig = paramSig,
                Prefix = prefix,
                ExplicitInterface = explicitInterface,
                Ordinal = owner.Members.Count,
                ReturnTypeText = Normalize(decl.ReturnType.ToString()),
            };
            owner.MembersByKey[localKey] = entity;
            owner.Members.Add(entity);
            model.Members.Add(entity);
        }

        entity.AddPart(new DeclPart { File = file, Node = decl, Identifier = decl.Identifier });
    }

    private static void AddEnumMember(DeclarationModel model, SourceFile file, EnumMemberDeclarationSyntax decl, TypeEntity owner)
    {
        var name = decl.Identifier.ValueText;
        var localKey = "V:" + name;
        owner.MemberShapes.Add(localKey);

        if (!owner.MembersByKey.TryGetValue(localKey, out var entity))
        {
            entity = new MemberEntity
            {
                Owner = owner,
                LocalKey = localKey,
                Name = name,
                Kind = DeclKind.EnumMember,
                Ordinal = owner.Members.Count,
                EnumValueText = decl.EqualsValue is null ? null : Normalize(decl.EqualsValue.Value.ToString()),
            };
            owner.MembersByKey[localKey] = entity;
            owner.Members.Add(entity);
            model.Members.Add(entity);
        }

        entity.AddPart(new DeclPart { File = file, Node = decl, Identifier = decl.Identifier });
    }

    private static DeclKind TypeKind(BaseTypeDeclarationSyntax decl) => decl switch
    {
        RecordDeclarationSyntax r when r.ClassOrStructKeyword.IsKind(SyntaxKind.StructKeyword) => DeclKind.RecordStruct,
        RecordDeclarationSyntax => DeclKind.Record,
        StructDeclarationSyntax => DeclKind.Struct,
        InterfaceDeclarationSyntax => DeclKind.Interface,
        EnumDeclarationSyntax => DeclKind.Enum,
        _ => DeclKind.Class,
    };

    /// <summary>Kind+name markers for non-reviewed members; used only for type similarity.</summary>
    private static IEnumerable<string> Shapes(MemberDeclarationSyntax member)
    {
        switch (member)
        {
            case PropertyDeclarationSyntax p:
                yield return "P:" + p.Identifier.ValueText;
                break;
            case EventDeclarationSyntax e:
                yield return "E:" + e.Identifier.ValueText;
                break;
            case BaseFieldDeclarationSyntax f:
                foreach (var v in f.Declaration.Variables)
                {
                    yield return "F:" + v.Identifier.ValueText;
                }
                break;
            case ConstructorDeclarationSyntax c:
                yield return "C:" + ParameterSignature(c.ParameterList);
                break;
            case IndexerDeclarationSyntax:
                yield return "I:this[]";
                break;
            case OperatorDeclarationSyntax o:
                yield return "O:" + o.OperatorToken.ValueText;
                break;
            case DelegateDeclarationSyntax d:
                yield return "D:" + d.Identifier.ValueText;
                break;
        }
    }

    public static string ParameterSignature(BaseParameterListSyntax? parameters)
    {
        if (parameters is null)
        {
            return "";
        }
        return string.Join(",", parameters.Parameters.Select(p =>
        {
            var modifiers = string.Join(" ", p.Modifiers.Where(m => !m.IsKind(SyntaxKind.ThisKeyword)).Select(m => m.ValueText));
            var type = Normalize(p.Type?.ToString() ?? "");
            return modifiers.Length == 0 ? type : $"{modifiers} {type}";
        }));
    }

    public static string CombineNamespace(string outer, string inner) =>
        outer.Length == 0 ? inner : inner.Length == 0 ? outer : $"{outer}.{inner}";

    /// <summary>Removes all whitespace (used for syntax-text identity, not for display).</summary>
    public static string Normalize(string text)
    {
        var buffer = new System.Text.StringBuilder(text.Length);
        foreach (var c in text)
        {
            if (!char.IsWhiteSpace(c))
            {
                buffer.Append(c);
            }
        }
        return buffer.ToString();
    }
}
