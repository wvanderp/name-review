/**
 * Builds a real Git repository containing the "Shop" C# solution (tests/fixtures/sample-repo)
 * on `main`, plus one branch per acceptance scenario. Each scenario lists the exact set of
 * qualified names that must be offered for review.
 *
 * Usable from tests (createSampleRepo) and from the command line (create-sample-repo.ts).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const SAMPLE_SOURCE = path.join(here, "sample-repo");

export const CORE = "src/Shop.Core/Shop.Core.csproj";
export const SLN = "Shop.sln";
export const SLNX = "Shop.slnx";

const ORDER_PROCESSING = "src/Shop.Core/Services/OrderProcessingService.cs";
const ORDER_SERVICE = "src/Shop.Core/Services/OrderService.cs";
const ORDER = "src/Shop.Core/Models/Order.cs";
const CUSTOMER = "src/Shop.Core/Models/Customer.cs";
const CUSTOMER_VALIDATION = "src/Shop.Core/Models/Customer.Validation.cs";
const ORDER_STATUS = "src/Shop.Core/Enums/OrderStatus.cs";
const STRING_EXTENSIONS = "src/Shop.Core/Utilities/StringExtensions.cs";

export interface RepoEditor {
  write(file: string, content: string): void;
  replace(file: string, search: string | RegExp, replacement: string): void;
  remove(file: string): void;
  move(from: string, to: string): void;
}

export interface Scenario {
  branch: string;
  description: string;
  apply(repo: RepoEditor): void;
  /** Expected qualified names when the given project/solution is selected (defaults to `expected`). */
  expected: string[];
  expectedFor?: Partial<Record<string, string[]>>;
}

const S = "Shop.Core.Services";
const M = "Shop.Core.Models";

export const scenarios: Scenario[] = [
  {
    branch: "scenario/add-class",
    description: "Add a class",
    apply: (r) =>
      r.write(
        "src/Shop.Core/Services/InvoiceGenerator.cs",
        `using Shop.Core.Models;

namespace Shop.Core.Services;

public class InvoiceGenerator
{
    public string Generate(Order order) => FormatLine(order.Reference, order.Total);

    private static string FormatLine(string label, decimal amount) => $"{label}: {amount:C}";
}
`,
      ),
    expected: [`${S}.InvoiceGenerator`, `${S}.InvoiceGenerator.Generate`, `${S}.InvoiceGenerator.FormatLine`],
  },
  {
    branch: "scenario/rename-class",
    description: "Rename a class (and therefore its constructor) — methods are unchanged",
    apply: (r) => r.replace(ORDER_PROCESSING, /OrderProcessingService/g, "OrderPipelineService"),
    expected: [`${S}.OrderPipelineService`],
  },
  {
    branch: "scenario/rename-class-and-file",
    description: "Rename a class together with its file",
    apply: (r) => {
      r.move(ORDER_PROCESSING, "src/Shop.Core/Services/OrderPipelineService.cs");
      r.replace("src/Shop.Core/Services/OrderPipelineService.cs", /OrderProcessingService/g, "OrderPipelineService");
    },
    expected: [`${S}.OrderPipelineService`],
  },
  {
    branch: "scenario/add-method",
    description: "Add a method",
    apply: (r) =>
      r.replace(
        ORDER_SERVICE,
        "    internal Task<int> CountAsync()",
        `    public void Cancel(Order order)
    {
        order.Status = Shop.Core.Enums.OrderStatus.Cancelled;
    }

    internal Task<int> CountAsync()`,
      ),
    expected: [`${S}.OrderService.Cancel`],
  },
  {
    branch: "scenario/rename-method",
    description: "Rename a method",
    apply: (r) => r.replace(ORDER_PROCESSING, "public Order ProcessData(string payload)", "public Order ParsePayload(string payload)"),
    expected: [`${S}.OrderProcessingService.ParsePayload`],
  },
  {
    branch: "scenario/modify-body",
    description: "Modify a method body",
    apply: (r) =>
      r.replace(ORDER_PROCESSING, "var order = new Order { Id = payload.Length, Reference = payload.Trim() };", `var trimmed = payload.Trim();
        var order = new Order { Id = trimmed.GetHashCode(), Reference = trimmed };`),
    expected: [],
  },
  {
    branch: "scenario/change-return-type",
    description: "Change a method return type",
    apply: (r) =>
      r.replace(
        ORDER_PROCESSING,
        `    public void MarkShipped(Order order)
    {
        order.Status = OrderStatus.Shipped;
        Console.WriteLine($"Order {order.Reference} shipped");
    }`,
        `    public bool MarkShipped(Order order)
    {
        order.Status = OrderStatus.Shipped;
        Console.WriteLine($"Order {order.Reference} shipped");
        return true;
    }`,
      ),
    expected: [],
  },
  {
    branch: "scenario/change-parameters",
    description: "Change method parameters",
    apply: (r) => {
      r.replace(ORDER_PROCESSING, "public Order ProcessData(string payload)", "public Order ProcessData(string payload, bool trim = true)");
      r.replace(ORDER_PROCESSING, "Reference = payload.Trim() }", "Reference = trim ? payload.Trim() : payload }");
    },
    expected: [],
  },
  {
    branch: "scenario/delete-method",
    description: "Delete a method",
    apply: (r) =>
      r.replace(
        ORDER_PROCESSING,
        "\n    private static bool IsValid(Order order) => order.Id > 0 && !string.IsNullOrWhiteSpace(order.Reference);\n",
        "",
      ),
    expected: [],
  },
  {
    branch: "scenario/move-method-between-files",
    description: "Move a method to another file of the same partial class",
    apply: (r) => {
      const method = `    public bool HasEmail()
    {
        return Email.Contains('@');
    }

`;
      r.replace(CUSTOMER, method, "");
      r.replace(CUSTOMER_VALIDATION, "    public bool Validate()", `${method}    public bool Validate()`);
    },
    expected: [],
  },
  {
    branch: "scenario/move-method-between-classes",
    description: "Move a method into a new class (only the new class is reviewed)",
    apply: (r) => {
      r.replace(
        ORDER_PROCESSING,
        `    public void MarkShipped(Order order)
    {
        order.Status = OrderStatus.Shipped;
        Console.WriteLine($"Order {order.Reference} shipped");
    }

`,
        "",
      );
      r.write(
        "src/Shop.Core/Services/ShippingService.cs",
        `using Shop.Core.Enums;
using Shop.Core.Models;

namespace Shop.Core.Services;

public class ShippingService
{
    public void MarkShipped(Order order)
    {
        order.Status = OrderStatus.Shipped;
        Console.WriteLine($"Order {order.Reference} shipped");
    }
}
`,
      );
    },
    expected: [`${S}.ShippingService`],
  },
  {
    branch: "scenario/rename-file",
    description: "Rename a source file without changing its contents",
    apply: (r) => r.move(ORDER, "src/Shop.Core/Models/PurchaseOrder.cs"),
    expected: [],
  },
  {
    branch: "scenario/add-enum",
    description: "Add an enum",
    apply: (r) =>
      r.write(
        "src/Shop.Core/Enums/PaymentMethod.cs",
        `namespace Shop.Core.Enums;

public enum PaymentMethod
{
    Card,
    Cash,
    Voucher = 10,
}
`,
      ),
    expected: [
      "Shop.Core.Enums.PaymentMethod",
      "Shop.Core.Enums.PaymentMethod.Card",
      "Shop.Core.Enums.PaymentMethod.Cash",
      "Shop.Core.Enums.PaymentMethod.Voucher",
    ],
  },
  {
    branch: "scenario/add-enum-member",
    description: "Add an enum member",
    apply: (r) => r.replace(ORDER_STATUS, "    Cancelled,\n", "    Cancelled,\n    Refunded,\n"),
    expected: ["Shop.Core.Enums.OrderStatus.Refunded"],
  },
  {
    branch: "scenario/rename-enum-member",
    description: "Rename an enum member",
    apply: (r) => r.replace(ORDER_STATUS, "    InProgress,\n", "    Processing,\n"),
    expected: ["Shop.Core.Enums.OrderStatus.Processing"],
  },
  {
    branch: "scenario/add-property-and-field",
    description: "Add a property and a field",
    apply: (r) =>
      r.replace(ORDER, "    public decimal Total { get; set; }\n", "    public decimal Total { get; set; }\n\n    public DateTime CreatedAt { get; init; }\n\n    private readonly List<string> _notes = new();\n"),
    expected: [],
  },
  {
    branch: "scenario/whitespace-and-comments",
    description: "Modify whitespace, comments and documentation",
    apply: (r) => {
      r.replace(ORDER_PROCESSING, "/// <summary>Turns a raw payload into an order.</summary>", "/// <summary>\n    /// Converts a raw payload into a new <see cref=\"Order\"/>.\n    /// </summary>");
      r.replace(ORDER_PROCESSING, "    public void MarkShipped(Order order)\n    {", "    // Marks an order as shipped.\n    public void MarkShipped(  Order order )\n    {\n");
      r.replace(ORDER_SERVICE, "    public Order Process(Order order)\n    {\n", "    public Order Process(Order order) {\n        // Persist first.\n");
    },
    expected: [],
  },
  {
    branch: "scenario/change-accessibility-and-attributes",
    description: "Change accessibility and attributes",
    apply: (r) => {
      r.replace(ORDER_PROCESSING, "private static bool IsValid(Order order)", "internal static bool IsValid(Order order)");
      r.replace(ORDER_PROCESSING, "    public void MarkShipped(Order order)", "    [Obsolete(\"Use the shipping service\")]\n    public void MarkShipped(Order order)");
    },
    expected: [],
  },
  {
    branch: "scenario/partial-class",
    description: "Add a new partial class spread over two files (one card per symbol)",
    apply: (r) => {
      r.write(
        "src/Shop.Core/Services/ReportBuilder.cs",
        `using System.Text;

namespace Shop.Core.Services;

public partial class ReportBuilder
{
    private readonly StringBuilder _text = new();

    public ReportBuilder AddLine(string line)
    {
        _text.AppendLine(line);
        return this;
    }

    partial void OnBuilt(string report);
}
`,
      );
      r.write(
        "src/Shop.Core/Services/ReportBuilder.Output.cs",
        `namespace Shop.Core.Services;

public partial class ReportBuilder
{
    public string Build()
    {
        var report = _text.ToString();
        OnBuilt(report);
        return report;
    }

    partial void OnBuilt(string report)
    {
        Console.WriteLine(report.Length);
    }
}
`,
      );
    },
    expected: [`${S}.ReportBuilder`, `${S}.ReportBuilder.AddLine`, `${S}.ReportBuilder.OnBuilt`, `${S}.ReportBuilder.Build`],
  },
  {
    branch: "scenario/change-namespace",
    description: "Change the namespace of a class",
    apply: (r) => r.replace(STRING_EXTENSIONS, "namespace Shop.Core.Utilities;", "namespace Shop.Core.Text;"),
    expected: [],
  },
  {
    branch: "scenario/add-overload",
    description: "Add an overload to a method that already has overloads",
    apply: (r) =>
      r.replace(
        ORDER_SERVICE,
        "    internal Task<int> CountAsync()",
        `    public Order Process(int id)
    {
        return _repository.Find(id) ?? new Order { Id = id };
    }

    internal Task<int> CountAsync()`,
      ),
    expected: [`${S}.OrderService.Process(int)`],
  },
  {
    branch: "scenario/symbol-kinds",
    description: "Add one of every included symbol kind (plus excluded local functions and lambdas)",
    apply: (r) => {
      r.write(
        "src/Shop.Core/Models/Pricing.cs",
        `namespace Shop.Core.Models;

public record Address(string Street, string City)
{
    public string Format() => $"{Street}, {City}";
}

public struct Money
{
    public decimal Amount;

    public static Money Zero() => new();
}

public readonly record struct Coordinates(double Latitude, double Longitude);

public interface IPricingRule
{
    decimal Apply(decimal amount);
}

public abstract class DiscountRule : IPricingRule
{
    public abstract decimal Apply(decimal amount);

    protected virtual bool IsEligible(Order order) => order.Total > 0;

    public static T Clamp<T>(T value, T minimum) where T : IComparable<T> => value.CompareTo(minimum) < 0 ? minimum : value;
}

public sealed class SeasonalDiscount : DiscountRule, IDisposable
{
    public SeasonalDiscount()
    {
    }

    public string Season { get; set; } = "Winter";

    public override decimal Apply(decimal amount) => amount * 0.9m;

    protected override bool IsEligible(Order order) => true;

    public async Task<decimal> ApplyLaterAsync(decimal amount)
    {
        await Task.Yield();
        return Apply(amount);
    }

    void IDisposable.Dispose()
    {
    }

    private int Helpers()
    {
        int Twice(int x) => x * 2;
        Func<int, int> square = y => y * y;
        return Twice(square(3));
    }

    public static SeasonalDiscount operator +(SeasonalDiscount a, SeasonalDiscount b) => a;
}

public static class OrderExtensions
{
    extension(Order order)
    {
        public bool IsLarge() => order.Total > 1000;

        public decimal Half => order.Total / 2;
    }
}
`,
      );
      r.replace(
        STRING_EXTENSIONS,
        "    public static string Truncate(",
        `    public static bool IsBlank(this string value) => string.IsNullOrWhiteSpace(value);

    public static string Truncate(`,
      );
    },
    expected: [
      `${M}.Address`,
      `${M}.Address.Format`,
      `${M}.Money`,
      `${M}.Money.Zero`,
      `${M}.Coordinates`,
      `${M}.IPricingRule`,
      `${M}.IPricingRule.Apply`,
      `${M}.DiscountRule`,
      `${M}.DiscountRule.Apply`,
      `${M}.DiscountRule.IsEligible`,
      `${M}.DiscountRule.Clamp<T>`,
      `${M}.SeasonalDiscount`,
      `${M}.SeasonalDiscount.Apply`,
      `${M}.SeasonalDiscount.IsEligible`,
      `${M}.SeasonalDiscount.ApplyLaterAsync`,
      `${M}.SeasonalDiscount.IDisposable.Dispose`,
      `${M}.SeasonalDiscount.Helpers`,
      `${M}.OrderExtensions`,
      `${M}.OrderExtensions.IsLarge`,
      "Shop.Core.Utilities.StringExtensions.IsBlank",
    ],
  },
  {
    branch: "scenario/rename-outer-class",
    description: "Rename an outer class; its nested type and methods keep their names",
    apply: (r) => r.replace(ORDER_SERVICE, /\bOrderService\b/g, "OrderCoordinator"),
    expected: [`${S}.OrderCoordinator`],
  },
  {
    branch: "scenario/linked-file",
    description: "Add a method to a file linked into two projects (one card)",
    apply: (r) => r.replace("shared/SharedInfo.cs", "    public static string Version() => \"1.0\";", "    public static string Version() => \"1.0\";\n\n    public static string Describe() => $\"{ProductName} {Version()}\";"),
    expected: ["Shop.Shared.SharedInfo.Describe"],
  },
  {
    branch: "scenario/other-project-in-solution",
    description: "Change only Shop.Api (in the solution, not in Shop.Core)",
    apply: (r) =>
      r.replace(
        "src/Shop.Api/OrdersEndpoint.cs",
        "    public Order Get(string reference) => _orders.Process(reference);",
        "    public Order Get(string reference) => _orders.Process(reference);\n\n    public Order Lookup(Order order) => _orders.Process(order);",
      ),
    expected: [],
    expectedFor: { [SLN]: ["Shop.Api.OrdersEndpoint.Lookup"], [SLNX]: ["Shop.Api.OrdersEndpoint.Lookup"] },
  },
  {
    branch: "scenario/unrelated-project",
    description: "Change only a project outside the selected solution",
    apply: (r) =>
      r.replace("tools/Scratch/ScratchPad.cs", "    public static void Doodle()", "    public static void Scribble()\n    {\n    }\n\n    public static void Doodle()"),
    expected: [],
  },
  {
    branch: "scenario/no-eligible-changes",
    description: "Only non-code changes",
    apply: (r) => r.write("README.md", "# Shop sample\n\nNothing to review here.\n"),
    expected: [],
  },
];

/** A realistic mixed branch used for the UI tests and for trying the application manually. */
export const demoScenario: Scenario = {
  branch: "feature/checkout-improvements",
  description: "Mixed realistic changes",
  apply: (r) => {
    r.move(ORDER_PROCESSING, "src/Shop.Core/Services/OrderPipeline.cs");
    r.replace("src/Shop.Core/Services/OrderPipeline.cs", /OrderProcessingService/g, "OrderPipeline");
    r.replace("src/Shop.Core/Services/OrderPipeline.cs", "public Order ProcessData(string payload)", "public Order HandleStuff(string payload)");
    r.replace(ORDER_STATUS, "    Cancelled,\n", "    Cancelled,\n    SomeOtherState,\n");
    r.replace(
      ORDER_SERVICE,
      "    internal Task<int> CountAsync()",
      `    public Order Process(int id)
    {
        return _repository.Find(id) ?? new Order { Id = id };
    }

    internal Task<int> CountAsync()`,
    );
    r.write(
      "src/Shop.Core/Services/CheckoutManager.cs",
      `using Shop.Core.Models;

namespace Shop.Core.Services;

/// <summary>Coordinates the checkout of a customer's basket.</summary>
public class CheckoutManager
{
    private readonly OrderService _orders;

    public CheckoutManager(OrderService orders)
    {
        _orders = orders;
    }

    /// <summary>Completes the checkout and returns the created order.</summary>
    public Order DoCheckout(Customer customer, decimal amount)
    {
        var order = _orders.Process(customer.Name);
        order.Total = amount;
        return order;
    }

    private static bool Check(decimal amount) => amount > 0;
}
`,
    );
    r.replace(ORDER, "    public decimal Total { get; set; }\n", "    public decimal Total { get; set; }\n\n    public string? Notes { get; set; }\n");
  },
  expected: [
    `${S}.OrderPipeline`,
    `${S}.OrderPipeline.HandleStuff`,
    "Shop.Core.Enums.OrderStatus.SomeOtherState",
    `${S}.OrderService.Process(int)`,
    `${S}.CheckoutManager`,
    `${S}.CheckoutManager.DoCheckout`,
    `${S}.CheckoutManager.Check`,
  ],
};

export function expectedFor(scenario: Scenario, project: string): string[] {
  return scenario.expectedFor?.[project] ?? scenario.expected;
}

function gitIn(repo: string, args: string[]) {
  return execFileSync(
    "git",
    ["-c", "user.name=Naming Review Tests", "-c", "user.email=tests@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args],
    { cwd: repo, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" },
  );
}

function editor(repo: string): RepoEditor {
  const abs = (file: string) => path.join(repo, file);
  return {
    write(file, content) {
      fs.mkdirSync(path.dirname(abs(file)), { recursive: true });
      fs.writeFileSync(abs(file), content);
    },
    replace(file, search, replacement) {
      const text = fs.readFileSync(abs(file), "utf8");
      const found = typeof search === "string" ? text.includes(search) : search.test(text);
      if (!found) throw new Error(`Fixture edit failed: '${String(search)}' not found in ${file}`);
      fs.writeFileSync(abs(file), typeof search === "string" ? text.replace(search, replacement) : text.replace(search, replacement));
    },
    remove(file) {
      gitIn(repo, ["rm", "-q", file]);
    },
    move(from, to) {
      fs.mkdirSync(path.dirname(abs(to)), { recursive: true });
      gitIn(repo, ["mv", from, to]);
    },
  };
}

function copyDirectory(from: string, to: string) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === "bin" || entry.name === "obj") continue;
    const source = path.join(from, entry.name);
    const destination = path.join(to, entry.name);
    if (entry.isDirectory()) copyDirectory(source, destination);
    else fs.copyFileSync(source, destination);
  }
}

export interface SampleRepo {
  root: string;
  scenarios: Scenario[];
  demo: Scenario;
}

/**
 * Creates the sample repository in `root` (which must not exist or be empty).
 * Leaves the demo branch checked out with uncommitted changes in the working tree.
 */
export function createSampleRepo(root: string): SampleRepo {
  if (fs.existsSync(root) && fs.readdirSync(root).length > 0) {
    throw new Error(`${root} already exists and is not empty.`);
  }
  copyDirectory(SAMPLE_SOURCE, root);
  fs.writeFileSync(path.join(root, ".gitignore"), "bin/\nobj/\n");
  gitIn(root, ["init", "-q", "-b", "main"]);
  gitIn(root, ["add", "-A"]);
  gitIn(root, ["commit", "-q", "-m", "Initial Shop solution"]);

  for (const scenario of [...scenarios, demoScenario]) {
    gitIn(root, ["checkout", "-q", "-b", scenario.branch, "main"]);
    scenario.apply(editor(root));
    gitIn(root, ["add", "-A"]);
    gitIn(root, ["commit", "-q", "--allow-empty", "-m", scenario.description]);
  }

  // main moves on after the feature branches were created: the merge base must be used.
  gitIn(root, ["checkout", "-q", "main"]);
  editor(root).replace("src/Shop.Core/Services/OrderService.cs", "public sealed class OrderService", "public sealed class OrderService // main moved on");
  editor(root).write("src/Shop.Core/Services/AuditTrail.cs", "namespace Shop.Core.Services;\n\npublic class AuditTrail\n{\n    public void Record(string message)\n    {\n    }\n}\n");
  gitIn(root, ["add", "-A"]);
  gitIn(root, ["commit", "-q", "-m", "Main moves on"]);

  gitIn(root, ["checkout", "-q", demoScenario.branch]);

  // Uncommitted work in progress must be ignored and left untouched.
  fs.appendFileSync(path.join(root, "src/Shop.Core/Models/Customer.cs"), "\n// work in progress\n");
  fs.writeFileSync(path.join(root, "src/Shop.Core/Models/Draft.cs"), "namespace Shop.Core.Models;\n\npublic class UncommittedDraft\n{\n}\n");

  return { root, scenarios, demo: demoScenario };
}
