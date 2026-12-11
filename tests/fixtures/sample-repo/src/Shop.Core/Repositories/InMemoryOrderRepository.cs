using Shop.Core.Models;

namespace Shop.Core.Repositories;

public class InMemoryOrderRepository : IOrderRepository, IDisposable
{
    private readonly Dictionary<int, Order> _orders = new();

    public void Save(Order order) => _orders[order.Id] = order;

    public IEnumerable<Order> All() => _orders.Values;

    public Order? Find(int id) => _orders.TryGetValue(id, out var order) ? order : null;

    void IDisposable.Dispose() => _orders.Clear();
}
