using Shop.Core.Models;
using Shop.Core.Repositories;

namespace Shop.Core.Services;

public sealed class OrderService
{
    private readonly IOrderRepository _repository;

    public OrderService(IOrderRepository repository)
    {
        _repository = repository;
    }

    public Order Process(string reference)
    {
        var order = new Order { Reference = reference };
        return Process(order);
    }

    public Order Process(Order order)
    {
        _repository.Save(order);
        return order;
    }

    internal Task<int> CountAsync() => Task.FromResult(_repository.All().Count());

    public sealed class Options
    {
        public int MaxItems { get; set; } = 100;

        public bool Validate() => MaxItems > 0;
    }
}
