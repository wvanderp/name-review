using Shop.Core.Enums;
using Shop.Core.Models;

namespace Shop.Core.Services;

/// <summary>Processes orders end to end.</summary>
public class OrderProcessingService
{
    private readonly List<Order> _processed = new();

    public OrderProcessingService()
    {
    }

    public int ProcessedCount => _processed.Count;

    /// <summary>Turns a raw payload into an order.</summary>
    public Order ProcessData(string payload)
    {
        var order = new Order { Id = payload.Length, Reference = payload.Trim() };
        _processed.Add(order);
        return order;
    }

    public void MarkShipped(Order order)
    {
        order.Status = OrderStatus.Shipped;
        Console.WriteLine($"Order {order.Reference} shipped");
    }

    private static bool IsValid(Order order) => order.Id > 0 && !string.IsNullOrWhiteSpace(order.Reference);
}
