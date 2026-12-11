using Shop.Core.Enums;

namespace Shop.Core.Models;

public class Order
{
    public int Id { get; set; }

    public string Reference { get; set; } = "";

    public OrderStatus Status { get; set; }

    public decimal Total { get; set; }

    public override string ToString() => $"{Reference} ({Status})";
}
