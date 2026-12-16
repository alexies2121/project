document.getElementById("year").textContent = new Date().getFullYear();

const contactForm = document.getElementById("contact-form");
const contactStatus = document.getElementById("contact-status");

contactForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = contactForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  contactStatus.textContent = "Sending your message…";
  contactStatus.classList.remove("is-error");

  try {
    const response = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(contactForm))),
    });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Your message could not be sent. Please try again.");
    }

    contactForm.reset();
    contactStatus.textContent = "Thanks for reaching out. Your message has been received.";
  } catch (error) {
    contactStatus.textContent =
      error instanceof TypeError
        ? "Unable to reach the server. Please try again in a moment."
        : error.message;
    contactStatus.classList.add("is-error");
  } finally {
    submitButton.disabled = false;
  }
});
