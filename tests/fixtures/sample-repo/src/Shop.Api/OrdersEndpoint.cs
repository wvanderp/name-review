using Shop.Core.Models;
using Shop.Core.Services;

namespace Shop.Api;

public class OrdersEndpoint
{
    private readonly OrderService _orders;

    public OrdersEndpoint(OrderService orders)
    {
        _orders = orders;
    }

    public Order Get(string reference) => _orders.Process(reference);
}
