import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import ActivityCardStack from "./ActivityCardStack.vue";

const activities = [
  { id: "one", title: "First review", when: "08:00", summary: "First detail", status: "Pending" },
  { id: "two", title: "Second review", when: "08:30", summary: "Second detail", status: "In progress" },
  { id: "three", title: "Third review", when: "09:00", summary: "Third detail", status: "Complete" },
];

describe("activity rotary file", () => {
  it("navigates previous and next without wrapping and identifies the selected item", async () => {
    const wrapper = mount(ActivityCardStack, { props: { activities } });
    expect(wrapper.text()).toContain("1 of 3");
    expect(wrapper.text()).toContain("First review");
    expect(wrapper.get('button[aria-label="Previous activity"]').attributes("disabled")).toBeDefined();

    await wrapper.get('button[aria-label="Next activity"]').trigger("click");
    expect(wrapper.text()).toContain("2 of 3");
    expect(wrapper.text()).toContain("Second detail");
    await wrapper.get('button[aria-label="Previous activity"]').trigger("click");
    expect(wrapper.text()).toContain("1 of 3");
    wrapper.unmount();
  });

  it("shows a useful empty state and disables both controls for a single item", async () => {
    const empty = mount(ActivityCardStack, { props: { activities: [] } });
    expect(empty.text()).toContain("No related activities are available.");
    expect(empty.find('[aria-label="Activity card navigation"]').exists()).toBe(false);
    empty.unmount();

    const single = mount(ActivityCardStack, { props: { activities: [activities[0]] } });
    expect(single.text()).toContain("1 of 1");
    expect(single.get('button[aria-label="Previous activity"]').attributes("disabled")).toBeDefined();
    expect(single.get('button[aria-label="Next activity"]').attributes("disabled")).toBeDefined();
    single.unmount();
  });

  it("preserves selection by id across refresh and clamps to the nearest remaining card", async () => {
    const wrapper = mount(ActivityCardStack, { props: { activities } });
    await wrapper.get('button[aria-label="Select activity 2: Second review"]').trigger("click");
    await wrapper.setProps({ activities: [...activities] });
    expect(wrapper.text()).toContain("2 of 3");
    expect(wrapper.text()).toContain("Second review");

    await wrapper.setProps({ activities: [activities[0], activities[2]] });
    expect(wrapper.text()).toContain("2 of 2");
    expect(wrapper.text()).toContain("Third review");
    wrapper.unmount();
  });
});