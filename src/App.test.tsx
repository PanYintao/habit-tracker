import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import App from "./App";
import { getLocalDateKey } from "./date";
import { STORAGE_KEY } from "./storage";

async function waitUntilReady() {
  const input = await screen.findByLabelText("新习惯名称");
  await waitFor(() => expect(input).toBeEnabled());
  return input;
}

async function addHabit(name: string) {
  const input = await waitUntilReady();
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "添加习惯" }));
  return screen.findByRole("button", { name: `标记完成：${name}` });
}

describe("习惯打卡应用", () => {
  it("首次打开时展示空状态和示例习惯", async () => {
    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "从一个小习惯开始" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "喝水" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "运动" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "阅读" })).toBeInTheDocument();
    expect(screen.getByLabelText("今天完成 0/0 项")).toBeInTheDocument();
  });

  it("可以新增习惯，并拒绝空白名称和重复名称", async () => {
    render(<App />);
    await waitUntilReady();

    fireEvent.click(screen.getByRole("button", { name: "添加习惯" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "先写下一个想坚持的习惯吧",
    );

    await addHabit("喝水");
    expect(screen.getByText("1 项")).toBeInTheDocument();

    const input = screen.getByLabelText("新习惯名称");
    fireEvent.change(input, { target: { value: " 喝水 " } });
    fireEvent.click(screen.getByRole("button", { name: "添加习惯" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "这个习惯已经在列表里了",
    );
  });

  it("点击卡片可切换完成状态并同步计数与进度", async () => {
    render(<App />);
    await addHabit("喝水");

    fireEvent.click(screen.getByRole("button", { name: "标记完成：喝水" }));

    expect(
      await screen.findByRole("button", { name: "取消完成：喝水" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("今天完成 1/1 项")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1",
    );

    fireEvent.click(screen.getByRole("button", { name: "取消完成：喝水" }));

    expect(
      await screen.findByRole("button", { name: "标记完成：喝水" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("今天完成 0/1 项")).toBeInTheDocument();
  });

  it("刷新页面后仍能读取习惯和当天完成状态", async () => {
    const firstRender = render(<App />);
    await addHabit("阅读");
    fireEvent.click(screen.getByRole("button", { name: "标记完成：阅读" }));
    await screen.findByRole("button", { name: "取消完成：阅读" });

    await waitFor(() => {
      const storedState = JSON.parse(
        window.localStorage.getItem(STORAGE_KEY) ?? "{}",
      ) as { completedByDate?: Record<string, string[]> };
      expect(storedState.completedByDate?.[getLocalDateKey()]).toHaveLength(1);
    });

    firstRender.unmount();
    render(<App />);

    expect(
      await screen.findByRole("button", { name: "取消完成：阅读" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("今天完成 1/1 项")).toBeInTheDocument();
  });

  it("可以原地改名并拒绝与其他习惯重名", async () => {
    render(<App />);
    await addHabit("喝水");
    await addHabit("运动");

    fireEvent.click(screen.getByRole("button", { name: "编辑习惯：喝水" }));
    const editInput = screen.getByLabelText("修改习惯名称");
    fireEvent.change(editInput, { target: { value: "运动" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "这个习惯已经在列表里了",
    );

    fireEvent.change(editInput, { target: { value: "早起喝水" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(
      await screen.findByRole("button", { name: "标记完成：早起喝水" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "标记完成：喝水" }),
    ).not.toBeInTheDocument();
  });

  it("删除前需要确认，确认后从列表和完成计数中移除", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    await addHabit("运动");
    fireEvent.click(screen.getByRole("button", { name: "标记完成：运动" }));
    await screen.findByRole("button", { name: "取消完成：运动" });

    fireEvent.click(screen.getByRole("button", { name: "删除习惯：运动" }));

    expect(confirmSpy).toHaveBeenCalledOnce();
    expect(
      await screen.findByRole("heading", { name: "从一个小习惯开始" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("今天完成 0/0 项")).toBeInTheDocument();
  });

  it("取消删除时保留习惯", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App />);
    await addHabit("运动");

    fireEvent.click(screen.getByRole("button", { name: "删除习惯：运动" }));

    expect(
      screen.getByRole("button", { name: "标记完成：运动" }),
    ).toBeInTheDocument();
  });

  it("跨过午夜后保留习惯，但重新从零开始计数", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 9, 20, 0, 0));

    render(<App />);
    await addHabit("喝水");
    fireEvent.click(screen.getByRole("button", { name: "标记完成：喝水" }));
    expect(
      await screen.findByLabelText("今天完成 1/1 项"),
    ).toBeInTheDocument();

    vi.setSystemTime(new Date(2026, 9, 10, 8, 0, 0));
    fireEvent.focus(window);

    expect(
      await screen.findByLabelText("今天完成 0/1 项"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "标记完成：喝水" }),
    ).toBeInTheDocument();
  });

  it("本地存储损坏时安全显示空状态", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not-json");

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "从一个小习惯开始" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("今天完成 0/0 项")).toBeInTheDocument();
  });

  it("从空状态点击示例名称即可快速添加", async () => {
    render(<App />);
    await waitUntilReady();

    fireEvent.click(screen.getByRole("button", { name: "阅读" }));

    expect(
      await screen.findByRole("button", { name: "标记完成：阅读" }),
    ).toBeInTheDocument();
    const card = screen.getByRole("listitem");
    expect(within(card).getByText("等待今天的一小步")).toBeInTheDocument();
  });
});
