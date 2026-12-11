using System.Security.Cryptography;
using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using NamingReview.Analyzer.Models;

namespace NamingReview.Analyzer.Analysis;

/// <summary>Turns matched target declarations into review cards with contextual information.</summary>
public sealed class SymbolBuilder(Dictionary<string, string> renamedFrom)
{
    private const int MaxSourceLines = 250;
    private const int MaxListEntries = 80;

    // Namespaces are shown separately on the card, so types are displayed minimally qualified.
    private static readonly SymbolDisplayFormat TypeFormat = SymbolDisplayFormat.MinimallyQualifiedFormat;

    // ------------------------------------------------------------------ types

    public ReviewSymbol BuildType(TypeEntity type, TypeEntity? original, HashSet<string> changedFiles)
    {
        var part = PrimaryPart(type, changedFiles);
        var decl = (BaseTypeDeclarationSyntax)part.Node;
        var symbol = DeclaredSymbol(part) as INamedTypeSymbol;

        var containing = ContainingTypeDisplay(type.Parent);
        var nameWithTypeParameters = type.Name + TypeParameterSuffix((decl as TypeDeclarationSyntax)?.TypeParameterList);
        var result = Base(type, part, original, changedFiles);

        result.Kind = KindName(type.Kind);
        result.Namespace = type.Namespace;
        result.ContainingType = containing;
        result.DisplayName = containing is null ? nameWithTypeParameters : $"{containing}.{nameWithTypeParameters}";
        result.QualifiedName = Join(type.Namespace, result.DisplayName);
        result.Accessibility = Accessibility(symbol, decl.Modifiers, type.Parent is null ? "internal" : "private", type.Parent?.Kind == DeclKind.Interface);
        result.Signature = TypeSignature(decl);
        result.Modifiers = Modifiers(decl.Modifiers);
        result.GenericParameters = GenericParameters((decl as TypeDeclarationSyntax)?.TypeParameterList, (decl as TypeDeclarationSyntax)?.ConstraintClauses);

        if (original is not null)
        {
            result.PreviousQualifiedName = Join(original.Namespace, Chain(original));
        }

        // Base type and interfaces: semantic when available, otherwise syntactic.
        if (symbol is not null && symbol.TypeKind != Microsoft.CodeAnalysis.TypeKind.Error)
        {
            var baseType = symbol.BaseType;
            if (baseType is not null && baseType.SpecialType is not (SpecialType.System_Object or SpecialType.System_ValueType or SpecialType.System_Enum)
                && !(symbol.IsRecord && baseType.SpecialType == SpecialType.System_Object))
            {
                result.BaseType = baseType.ToDisplayString(TypeFormat);
            }
            if (symbol.TypeKind == Microsoft.CodeAnalysis.TypeKind.Enum && symbol.EnumUnderlyingType is { SpecialType: not SpecialType.System_Int32 } underlying)
            {
                result.BaseType = underlying.ToDisplayString(TypeFormat);
            }
            var interfaces = symbol.Interfaces.Select(i => i.ToDisplayString(TypeFormat)).ToList();
            result.Interfaces = NullIfEmpty(interfaces);
        }
        else if (decl.BaseList is not null)
        {
            var entries = decl.BaseList.Types.Select(t => Collapse(t.Type.ToString())).ToList();
            var interfaces = entries.Where(LooksLikeInterface).ToList();
            var baseType = type.KindCategory == "class" ? entries.FirstOrDefault(e => !LooksLikeInterface(e)) : null;
            result.BaseType = baseType;
            result.Interfaces = NullIfEmpty(interfaces);
        }

        // Members of the type itself; siblings when nested.
        result.Members = NullIfEmpty(type.Parts
            .SelectMany(p => MemberSummaries(p.Node))
            .Distinct()
            .Take(MaxListEntries)
            .ToList());
        if (type.Parent is not null)
        {
            result.SiblingMembers = NullIfEmpty(type.Parent.Parts
                .SelectMany(p => MemberSummaries(p.Node, exclude: decl))
                .Distinct()
                .Take(MaxListEntries)
                .ToList());
        }
        return result;
    }

    // ---------------------------------------------------------------- members

    public ReviewSymbol BuildMember(MemberEntity member, MemberEntity? original, HashSet<string> changedFiles)
    {
        var part = PrimaryPart(member, changedFiles);
        var symbol = DeclaredSymbol(part);
        var owner = member.Owner;
        var containing = ContainingTypeDisplay(owner)!;
        var result = Base(member, part, original, changedFiles);

        result.Namespace = owner.Namespace;
        result.ContainingType = containing;

        if (part.Node is EnumMemberDeclarationSyntax enumMember)
        {
            result.Kind = "enumMember";
            result.DisplayName = $"{containing}.{member.Name}";
            result.QualifiedName = Join(owner.Namespace, result.DisplayName);
            result.Accessibility = "public";
            result.Signature = Collapse(enumMember.WithAttributeLists(default).WithoutTrivia().ToString());
        }
        else
        {
            var method = (MethodDeclarationSyntax)part.Node;
            var methodSymbol = symbol as IMethodSymbol;
            var nameWithTypeParameters = member.Name + TypeParameterSuffix(method.TypeParameterList);
            var explicitPrefix = member.ExplicitInterface is null ? "" : $"{Collapse(method.ExplicitInterfaceSpecifier!.Name.ToString())}.";

            result.Kind = "method";
            result.ExplicitInterface = member.ExplicitInterface is null ? null : Collapse(method.ExplicitInterfaceSpecifier!.Name.ToString());
            result.DisplayName = $"{containing}.{explicitPrefix}{nameWithTypeParameters}";

            // Overloads with the same displayed name are disambiguated with parameter types.
            var overloads = owner.Members.Count(m => m.Kind == DeclKind.Method && m.Name == member.Name && m.Prefix == member.Prefix);
            var parameterTypes = ParameterTypes(method, methodSymbol);
            result.QualifiedName = Join(owner.Namespace, result.DisplayName) + (overloads > 1 ? $"({string.Join(", ", parameterTypes)})" : "");

            var defaultAccessibility = owner.Kind == DeclKind.Interface ? "public" : "private";
            result.Accessibility = Accessibility(methodSymbol, method.Modifiers, defaultAccessibility, owner.Kind == DeclKind.Interface);
            if (member.ExplicitInterface is not null)
            {
                result.Accessibility = "explicit interface implementation";
            }
            result.Signature = MethodSignature(method);
            result.Modifiers = Modifiers(method.Modifiers);
            result.ReturnType = methodSymbol?.ReturnType is { TypeKind: not Microsoft.CodeAnalysis.TypeKind.Error } returnType
                ? returnType.ToDisplayString(TypeFormat)
                : Collapse(method.ReturnType.ToString());
            result.Parameters = NullIfEmpty(method.ParameterList.Parameters.Select(p => Collapse(p.ToString())).ToList());
            result.GenericParameters = GenericParameters(method.TypeParameterList, method.ConstraintClauses);
            result.Interfaces = NullIfEmpty(ImplementedInterfaceMembers(methodSymbol));
            if (methodSymbol?.OverriddenMethod is { } overridden)
            {
                result.BaseType = overridden.ContainingType.ToDisplayString(TypeFormat);
            }
        }

        if (original is not null)
        {
            result.PreviousQualifiedName = Join(original.Owner.Namespace, $"{Chain(original.Owner)}.{original.Name}");
        }

        result.SiblingMembers = NullIfEmpty(owner.Parts
            .SelectMany(p => MemberSummaries(p.Node, exclude: part.Node))
            .Distinct()
            .Take(MaxListEntries)
            .ToList());
        return result;
    }

    // ---------------------------------------------------------------- shared

    private ReviewSymbol Base(Entity entity, DeclPart part, Entity? original, HashSet<string> changedFiles)
    {
        var tree = part.File.Tree;
        var identifierLine = tree.GetLineSpan(part.Identifier.Span).StartLinePosition.Line + 1;
        var span = tree.GetLineSpan(part.Node.Span);

        var otherFiles = entity.FilePaths.Where(p => p != part.File.RelPath).ToList();
        return new ReviewSymbol
        {
            Id = StableId(entity),
            Name = entity.Name,
            ChangeKind = original is null ? "added" : "renamed",
            PreviousName = original?.Name,
            FilePath = part.File.RelPath,
            PreviousFilePath = renamedFrom.TryGetValue(part.File.RelPath, out var previousPath) ? previousPath : null,
            LineNumber = identifierLine,
            StartLine = span.StartLinePosition.Line + 1,
            EndLine = span.EndLinePosition.Line + 1,
            OtherFilePaths = NullIfEmpty(otherFiles),
            SourceCode = SourceCode(part.Node),
            Documentation = Documentation(part.Node),
            Attributes = NullIfEmpty(Attributes(part.Node)),
        };
    }

    /// <summary>
    /// The declaration shown on the card: for partial declarations, prefer a part in a changed file
    /// and, for partial methods, the implementing part (the one with a body).
    /// </summary>
    private static DeclPart PrimaryPart(Entity entity, HashSet<string> changedFiles)
    {
        return entity.Parts
            .OrderByDescending(p => changedFiles.Contains(p.File.RelPath))
            .ThenByDescending(p => p.Node is MethodDeclarationSyntax m && (m.Body is not null || m.ExpressionBody is not null))
            .ThenByDescending(p => p.Node.Span.Length)
            .First();
    }

    private static ISymbol? DeclaredSymbol(DeclPart part)
    {
        try
        {
            return part.File.Model?.GetDeclaredSymbol(part.Node);
        }
        catch
        {
            return null;
        }
    }

    private static string StableId(Entity entity)
    {
        var key = entity switch
        {
            TypeEntity t => "T|" + t.Key,
            MemberEntity m => "M|" + m.Owner.Key + "|" + m.LocalKey,
            _ => entity.Name,
        };
        return Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(key)))[..16].ToLowerInvariant();
    }

    private static string KindName(DeclKind kind) => kind switch
    {
        DeclKind.Class => "class",
        DeclKind.Record => "record",
        DeclKind.RecordStruct => "recordStruct",
        DeclKind.Struct => "struct",
        DeclKind.Interface => "interface",
        DeclKind.Enum => "enum",
        DeclKind.EnumMember => "enumMember",
        _ => "method",
    };

    private string? ContainingTypeDisplay(TypeEntity? type)
    {
        if (type is null)
        {
            return null;
        }
        var names = new List<string>();
        for (var t = type; t is not null; t = t.Parent)
        {
            var decl = t.Parts[0].Node as TypeDeclarationSyntax;
            names.Add(t.Name + TypeParameterSuffix(decl?.TypeParameterList));
        }
        names.Reverse();
        return string.Join(".", names);
    }

    private static string Chain(TypeEntity type)
    {
        var names = new List<string>();
        for (var t = type; t is not null; t = t.Parent)
        {
            names.Add(t.Name);
        }
        names.Reverse();
        return string.Join(".", names);
    }

    private static string TypeParameterSuffix(TypeParameterListSyntax? list) =>
        list is null || list.Parameters.Count == 0 ? "" : "<" + string.Join(", ", list.Parameters.Select(p => p.Identifier.ValueText)) + ">";

    private static string Join(string ns, string name) => ns.Length == 0 ? name : $"{ns}.{name}";

    private static List<string> ParameterTypes(MethodDeclarationSyntax method, IMethodSymbol? symbol)
    {
        if (symbol is not null && symbol.Parameters.All(p => p.Type.TypeKind != Microsoft.CodeAnalysis.TypeKind.Error))
        {
            return symbol.Parameters.Select(p =>
            {
                var prefix = p.RefKind switch
                {
                    RefKind.Ref => "ref ",
                    RefKind.Out => "out ",
                    RefKind.In => "in ",
                    RefKind.RefReadOnlyParameter => "ref readonly ",
                    _ => "",
                };
                return prefix + p.Type.ToDisplayString(SymbolDisplayFormat.MinimallyQualifiedFormat);
            }).ToList();
        }
        return method.ParameterList.Parameters.Select(p =>
        {
            var modifiers = p.Modifiers.Where(m => m.IsKind(SyntaxKind.RefKeyword) || m.IsKind(SyntaxKind.OutKeyword) || m.IsKind(SyntaxKind.InKeyword)).Select(m => m.ValueText + " ");
            return string.Concat(modifiers) + Collapse(p.Type?.ToString() ?? "");
        }).ToList();
    }

    private static string Accessibility(ISymbol? symbol, SyntaxTokenList modifiers, string fallbackDefault, bool interfaceMember)
    {
        if (symbol is not null && symbol.DeclaredAccessibility != Microsoft.CodeAnalysis.Accessibility.NotApplicable)
        {
            return symbol.DeclaredAccessibility switch
            {
                Microsoft.CodeAnalysis.Accessibility.Public => "public",
                Microsoft.CodeAnalysis.Accessibility.Private => "private",
                Microsoft.CodeAnalysis.Accessibility.Protected => "protected",
                Microsoft.CodeAnalysis.Accessibility.Internal => modifiers.Any(SyntaxKind.FileKeyword) ? "file" : "internal",
                Microsoft.CodeAnalysis.Accessibility.ProtectedOrInternal => "protected internal",
                Microsoft.CodeAnalysis.Accessibility.ProtectedAndInternal => "private protected",
                _ => fallbackDefault,
            };
        }

        var has = (SyntaxKind k) => modifiers.Any(k);
        if (has(SyntaxKind.ProtectedKeyword) && has(SyntaxKind.InternalKeyword)) return "protected internal";
        if (has(SyntaxKind.PrivateKeyword) && has(SyntaxKind.ProtectedKeyword)) return "private protected";
        if (has(SyntaxKind.PublicKeyword)) return "public";
        if (has(SyntaxKind.PrivateKeyword)) return "private";
        if (has(SyntaxKind.ProtectedKeyword)) return "protected";
        if (has(SyntaxKind.InternalKeyword)) return "internal";
        if (has(SyntaxKind.FileKeyword)) return "file";
        return interfaceMember ? "public" : fallbackDefault;
    }

    private static List<string>? Modifiers(SyntaxTokenList modifiers)
    {
        var list = modifiers.Select(m => m.ValueText).ToList();
        return NullIfEmpty(list);
    }

    private static string TypeSignature(BaseTypeDeclarationSyntax decl)
    {
        var builder = new StringBuilder();
        foreach (var modifier in decl.Modifiers)
        {
            builder.Append(modifier.ValueText).Append(' ');
        }
        switch (decl)
        {
            case RecordDeclarationSyntax record:
                builder.Append("record ");
                if (!record.ClassOrStructKeyword.IsKind(SyntaxKind.None))
                {
                    builder.Append(record.ClassOrStructKeyword.ValueText).Append(' ');
                }
                break;
            case TypeDeclarationSyntax type:
                builder.Append(type.Keyword.ValueText).Append(' ');
                break;
            case EnumDeclarationSyntax e:
                builder.Append(e.EnumKeyword.ValueText).Append(' ');
                break;
        }
        builder.Append(decl.Identifier.ValueText);
        if (decl is TypeDeclarationSyntax typeDecl)
        {
            builder.Append(typeDecl.TypeParameterList?.ToString());
            builder.Append(typeDecl.ParameterList?.ToString());
        }
        if (decl.BaseList is not null)
        {
            builder.Append(' ').Append(decl.BaseList.ToString());
        }
        if (decl is TypeDeclarationSyntax withConstraints)
        {
            foreach (var clause in withConstraints.ConstraintClauses)
            {
                builder.Append(' ').Append(clause.ToString());
            }
        }
        return Collapse(builder.ToString());
    }

    private static string MethodSignature(MethodDeclarationSyntax method)
    {
        var header = method
            .WithAttributeLists(default)
            .WithBody(null)
            .WithExpressionBody(null)
            .WithSemicolonToken(SyntaxFactory.MissingToken(SyntaxKind.SemicolonToken))
            .WithoutTrivia();
        return Collapse(header.ToString());
    }

    private static List<string>? GenericParameters(TypeParameterListSyntax? list, SyntaxList<TypeParameterConstraintClauseSyntax>? constraints)
    {
        if (list is null || list.Parameters.Count == 0)
        {
            return null;
        }
        return list.Parameters.Select(p =>
        {
            var clause = constraints?.FirstOrDefault(c => c.Name.Identifier.ValueText == p.Identifier.ValueText);
            var variance = p.VarianceKeyword.IsKind(SyntaxKind.None) ? "" : p.VarianceKeyword.ValueText + " ";
            return clause is null
                ? variance + p.Identifier.ValueText
                : $"{variance}{p.Identifier.ValueText} : {Collapse(clause.Constraints.ToString())}";
        }).ToList();
    }

    private static List<string> ImplementedInterfaceMembers(IMethodSymbol? method)
    {
        var result = new List<string>();
        if (method is null)
        {
            return result;
        }
        try
        {
            foreach (var explicitImpl in method.ExplicitInterfaceImplementations)
            {
                result.Add(explicitImpl.ToDisplayString(SymbolDisplayFormat.CSharpShortErrorMessageFormat));
            }
            var containing = method.ContainingType;
            if (containing is not null && method.MethodKind == MethodKind.Ordinary)
            {
                foreach (var iface in containing.AllInterfaces)
                {
                    foreach (var interfaceMember in iface.GetMembers().OfType<IMethodSymbol>())
                    {
                        if (SymbolEqualityComparer.Default.Equals(containing.FindImplementationForInterfaceMember(interfaceMember), method))
                        {
                            result.Add(interfaceMember.ToDisplayString(SymbolDisplayFormat.CSharpShortErrorMessageFormat));
                        }
                    }
                }
            }
        }
        catch
        {
            // Best effort only.
        }
        return result.Distinct().ToList();
    }

    private static List<string> Attributes(SyntaxNode node)
    {
        var lists = node switch
        {
            MemberDeclarationSyntax m => m.AttributeLists,
            _ => default,
        };
        var result = new List<string>();
        foreach (var list in lists)
        {
            var target = list.Target is null ? "" : list.Target.Identifier.ValueText + ": ";
            foreach (var attribute in list.Attributes)
            {
                result.Add($"[{target}{Collapse(attribute.ToString())}]");
            }
        }
        return result;
    }

    private static string? Documentation(SyntaxNode node)
    {
        var trivia = node.GetLeadingTrivia()
            .Select(t => t.GetStructure())
            .OfType<DocumentationCommentTriviaSyntax>()
            .LastOrDefault();
        if (trivia is null)
        {
            return null;
        }
        var lines = trivia.ToFullString()
            .Split('\n')
            .Select(l => l.Trim())
            .Select(l => l.StartsWith("///", StringComparison.Ordinal) ? l[3..] : l)
            .Select(l => l.StartsWith(' ') ? l[1..] : l)
            .Select(l => l.TrimEnd())
            .ToList();
        var text = string.Join("\n", lines).Trim();
        return text.Length == 0 ? null : text;
    }

    private static string SourceCode(SyntaxNode node)
    {
        var text = node.SyntaxTree.GetText();
        var startLine = text.Lines.GetLineFromPosition(node.SpanStart);
        var endLine = text.Lines.GetLineFromPosition(node.Span.End);
        var lines = new List<string>();
        for (var i = startLine.LineNumber; i <= endLine.LineNumber; i++)
        {
            lines.Add(text.Lines[i].ToString().TrimEnd());
        }

        // Dedent by the common leading whitespace.
        var indent = lines.Where(l => l.Trim().Length > 0)
            .Select(l => l.Length - l.TrimStart().Length)
            .DefaultIfEmpty(0)
            .Min();
        var dedented = lines.Select(l => l.Length >= indent ? l[indent..] : l.TrimStart()).ToList();
        if (dedented.Count > MaxSourceLines)
        {
            dedented = dedented.Take(MaxSourceLines).Append($"// … {dedented.Count - MaxSourceLines} more lines").ToList();
        }
        return string.Join("\n", dedented);
    }

    /// <summary>Short C#-like summaries of the members declared directly inside a type declaration.</summary>
    private static IEnumerable<string> MemberSummaries(SyntaxNode typeNode, SyntaxNode? exclude = null)
    {
        IEnumerable<SyntaxNode> members = typeNode switch
        {
            EnumDeclarationSyntax e => e.Members,
            TypeDeclarationSyntax t => t.Members,
            _ => [],
        };
        foreach (var member in members)
        {
            if (exclude is not null && member == exclude)
            {
                continue;
            }
            var summary = member switch
            {
                EnumMemberDeclarationSyntax em => Collapse(em.WithAttributeLists(default).WithoutTrivia().ToString()),
                MethodDeclarationSyntax m => MethodSignature(m),
                PropertyDeclarationSyntax p => Collapse($"{p.Modifiers} {p.Type} {p.ExplicitInterfaceSpecifier}{p.Identifier.ValueText} {{ … }}"),
                IndexerDeclarationSyntax ix => Collapse($"{ix.Modifiers} {ix.Type} this{ix.ParameterList} {{ … }}"),
                BaseFieldDeclarationSyntax f => Collapse($"{f.Modifiers} {f.Declaration};"),
                ConstructorDeclarationSyntax c => Collapse($"{c.Modifiers} {c.Identifier.ValueText}{c.ParameterList}"),
                DestructorDeclarationSyntax d => $"~{d.Identifier.ValueText}()",
                OperatorDeclarationSyntax o => Collapse($"{o.Modifiers} {o.ReturnType} operator {o.OperatorToken.ValueText}{o.ParameterList}"),
                ConversionOperatorDeclarationSyntax co => Collapse($"{co.Modifiers} {co.ImplicitOrExplicitKeyword.ValueText} operator {co.Type}{co.ParameterList}"),
                DelegateDeclarationSyntax dd => Collapse($"{dd.Modifiers} delegate {dd.ReturnType} {dd.Identifier.ValueText}{dd.ParameterList}"),
                TypeDeclarationSyntax ext when ext.IsKind(SyntaxKind.ExtensionBlockDeclaration) => Collapse($"extension{ext.ParameterList} {{ … }}"),
                BaseTypeDeclarationSyntax bt => TypeSignature(bt),
                _ => null,
            };
            if (!string.IsNullOrWhiteSpace(summary))
            {
                yield return summary;
            }
        }
    }

    private static bool LooksLikeInterface(string name)
    {
        var simple = name.Split('.').Last();
        return simple.Length > 1 && simple[0] == 'I' && char.IsUpper(simple[1]);
    }

    private static string Collapse(string text) =>
        string.Join(" ", text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    private static List<string>? NullIfEmpty(List<string> list) => list.Count == 0 ? null : list;
}
